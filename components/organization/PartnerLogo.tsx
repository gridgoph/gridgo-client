import { useEffect, useRef, useState } from "react";
import { Image, Text, View } from "react-native";

import { OrgTile } from "@/components/MemberParts";
import { PrimaryButton } from "@/components/PrimaryButton";
import { StatusChip } from "@/components/StatusChip";
import { uploadFile, type UploadHandle } from "@/lib/api";
import { refusal } from "@/lib/organizationMembers";
import { submitPartnerLogo, type Partnership } from "@/lib/organizationMembersApi";
import { pickImage } from "@/lib/pickImage";
import { useOrganizationMembers } from "@/store/organizationMembers";
import { useSession } from "@/store/session";

const statuses = {
  pending: { label: "Waiting for GRIDGO review", tone: "warning", icon: "clock" },
  approved: { label: "Approved", tone: "success", icon: "circle-check" },
  rejected: { label: "Rejected", tone: "error", icon: "circle-x" },
} as const;

const IMAGE_GUIDE = "Choose a square JPEG, PNG or WebP, 512 to 4096 pixels per side and up to 5 MB.";

export function PartnerLogo({ partnership }: { partnership: Partnership }) {
  const { version, logoReview, logoFileId } = partnership;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const upload = useRef<UploadHandle | null>(null);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      upload.current?.cancel();
    };
  }, []);

  if (version == null || logoReview === undefined) return null;
  const choose = async () => {
    if (busy) return;
    const owner = useSession.getState().user?.id;
    const current = () => mounted.current && owner && owner === useSession.getState().user?.id;
    setBusy(true);
    setError("");
    try {
      const picked = await pickImage();
      if (!current() || !picked) return;
      if ("error" in picked) return setError(picked.error);
      const { asset } = picked;
      if ((asset.size ?? 0) > 5 * 1024 * 1024) return setError(IMAGE_GUIDE);
      // React Native Web still exposes only the callback overload.
      const square = await new Promise<boolean>((resolve) => {
        Image.getSize(asset.uri, (width, height) => {
          resolve(width === height && width >= 512 && width <= 4096);
        }, () => resolve(false));
      });
      if (!current()) return;
      if (!square) return setError(IMAGE_GUIDE);
      upload.current = uploadFile(asset, "organization_logo");
      const file = await upload.current.done;
      if (!current()) return;
      const submitted = await submitPartnerLogo(file.fileId, version);
      if (!current()) return;
      useOrganizationMembers.setState((s) => s.partnership?.version === version
        ? { partnership: { ...s.partnership, ...submitted } } : {});
      await useOrganizationMembers.getState().loadPartnership();
    } catch (failure) {
      if (!current()) return;
      const code = refusal(failure);
      if (code === "organization_partner_stale" || code === "organization_partner_required") {
        setError("Your partnership changed. Check the latest review before uploading again.");
        await useOrganizationMembers.getState().loadPartnership();
      } else {
        setError(["invalid_organization_logo", "invalid_file_type", "file_too_large"].includes(code ?? "")
          ? IMAGE_GUIDE : "Could not submit this logo. Check your connection and try again.");
      }
    } finally {
      upload.current = null;
      if (mounted.current) setBusy(false);
    }
  };

  return (
    <View className="gg-card gap-3">
      <Text className="text-overline text-text-muted">ORGANIZATION LOGO</Text>
      <View className="flex-row items-center gap-3">
        <OrgTile entry={partnership} size={72} />
        <View className="min-w-0 flex-1 items-start gap-2">
          {logoReview && statuses[logoReview.status] ? <StatusChip {...statuses[logoReview.status]} /> : null}
          <Text className="text-caption text-text-secondary">
            Square image, at least 512 × 512. Shows on member chips, My orgs, member cards and checkout.
          </Text>
        </View>
      </View>
      {logoReview?.status === "rejected" && logoReview.reason ? (
        <Text className="text-body text-text-primary">{logoReview.reason}</Text>
      ) : null}
      {logoFileId && logoReview && logoReview.fileId !== logoFileId ? (
        <Text className="text-caption text-text-secondary">Your approved logo stays visible until a replacement is approved.</Text>
      ) : null}
      {error ? <Text className="text-body text-error" accessibilityRole="alert">{error}</Text> : null}
      <PrimaryButton label={busy ? "Submitting…" : logoReview || logoFileId ? "Upload new logo" : "Upload logo"}
        disabled={busy} onPress={choose} />
    </View>
  );
}
