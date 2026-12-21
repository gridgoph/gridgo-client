import { useEffect, useRef, useState } from "react";
import { Text, View } from "react-native";

import { OrgTile } from "@/components/MemberParts";
import { PrimaryButton } from "@/components/PrimaryButton";
import { StatusChip } from "@/components/StatusChip";
import { LogoCropModal } from "@/components/organization/LogoCropModal";
import { ProblemLine } from "@/components/organization/MemberParts";
import { uploadFile, type UploadHandle } from "@/lib/api";
import { refusal } from "@/lib/organizationMembers";
import { submitPartnerLogo, type Partnership } from "@/lib/organizationMembersApi";
import {
  exportCroppedLogo,
  LOGO_CARD_GUIDE,
  LOGO_SERVER_REFUSED,
  pickLogoSource,
  preparePickedLogo,
  type LogoCandidate,
  type LogoCropRect,
} from "@/lib/partnerLogo";
import { useOrganizationMembers } from "@/store/organizationMembers";
import { useSession } from "@/store/session";

const statuses = {
  pending: { label: "Waiting for GRIDGO review", tone: "warning", icon: "clock" },
  approved: { label: "Approved", tone: "success", icon: "circle-check" },
  rejected: { label: "Rejected", tone: "error", icon: "circle-x" },
} as const;

export function PartnerLogo({ partnership }: { partnership: Partnership }) {
  const { version, logoReview, logoFileId } = partnership;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [candidate, setCandidate] = useState<LogoCandidate | null>(null);
  const [cropSaving, setCropSaving] = useState(false);
  const [cropError, setCropError] = useState("");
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
    if (busy || cropSaving) return;
    const owner = useSession.getState().user?.id;
    const current = () => mounted.current && owner && owner === useSession.getState().user?.id;
    setBusy(true);
    setError("");
    setCropError("");
    try {
      const picked = await pickLogoSource();
      if (!current() || !picked) return;
      if ("error" in picked) return setError(picked.error);
      const prepared = await preparePickedLogo(picked.asset);
      if (!current()) return;
      if ("error" in prepared) return setError(prepared.error);
      setCandidate(prepared.candidate);
    } finally {
      if (mounted.current) setBusy(false);
    }
  };

  const confirmCrop = async (crop: LogoCropRect, untouched: boolean) => {
    if (!candidate || busy || cropSaving) return;
    const activeCandidate = candidate;
    const owner = useSession.getState().user?.id;
    const current = () => mounted.current && owner && owner === useSession.getState().user?.id;
    setCropSaving(true);
    setCropError("");
    let revokeExport: (() => void) | undefined;
    try {
      const exported = await exportCroppedLogo(activeCandidate, crop, { untouched });
      if (!current()) {
        if ("revoke" in exported) exported.revoke?.();
        return;
      }
      if ("error" in exported) {
        setCropError(exported.error);
        return;
      }
      revokeExport = exported.revoke;
      setCandidate(null);
      setCropSaving(false);
      setBusy(true);
      setError("");

      upload.current = uploadFile(exported.asset, "organization_logo");
      const file = await upload.current.done;
      if (!current()) return;
      const submitted = await submitPartnerLogo(file.fileId, version);
      if (!current()) return;
      useOrganizationMembers.setState((s) =>
        s.partnership?.version === version
          ? { partnership: { ...s.partnership, ...submitted } }
          : {},
      );
      await useOrganizationMembers.getState().loadPartnership();
    } catch (failure) {
      if (!current()) return;
      const code = refusal(failure);
      if (code === "organization_partner_stale" || code === "organization_partner_required") {
        setError("Your partnership changed. Check the latest review before uploading again.");
        await useOrganizationMembers.getState().loadPartnership();
      } else {
        setError(
          ["invalid_organization_logo", "invalid_file_type", "file_too_large"].includes(code ?? "")
            ? LOGO_SERVER_REFUSED
            : "Could not submit this logo. Check your connection and try again.",
        );
      }
    } finally {
      revokeExport?.();
      upload.current = null;
      if (mounted.current) {
        setCropSaving(false);
        setBusy(false);
      }
    }
  };

  const cancelCrop = () => {
    if (cropSaving) return;
    setCandidate(null);
    setCropError("");
  };

  const chooseAnother = () => {
    if (cropSaving) return;
    setCandidate(null);
    setCropError("");
    void choose();
  };

  return (
    <View className="gg-card gap-3">
      <Text className="text-overline text-text-muted">ORGANIZATION LOGO</Text>
      <View className="flex-row items-center gap-3">
        <OrgTile entry={partnership} size={72} />
        <View className="min-w-0 flex-1 items-start gap-2">
          {logoReview && statuses[logoReview.status] ? <StatusChip {...statuses[logoReview.status]} /> : null}
          <Text className="text-caption text-text-secondary">{LOGO_CARD_GUIDE}</Text>
        </View>
      </View>
      {logoReview?.status === "rejected" && logoReview.reason ? (
        <Text className="text-body text-text-primary">{logoReview.reason}</Text>
      ) : null}
      {logoFileId && logoReview && logoReview.fileId !== logoFileId ? (
        <Text className="text-caption text-text-secondary">
          Your approved logo stays visible until a replacement is approved.
        </Text>
      ) : null}
      {error ? <ProblemLine message={error} /> : null}
      <PrimaryButton
        label={busy ? "Submitting…" : logoReview || logoFileId ? "Upload new logo" : "Upload logo"}
        disabled={busy || cropSaving}
        onPress={choose}
      />
      <LogoCropModal
        candidate={candidate}
        saving={cropSaving}
        error={cropError}
        onCancel={cancelCrop}
        onChooseAnother={chooseAnother}
        onConfirm={confirmCrop}
      />
    </View>
  );
}
