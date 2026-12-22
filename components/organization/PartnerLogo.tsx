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
  LOGO_LIBRARY_REFUSED,
  LOGO_SERVER_REFUSED,
  pickLogoSource,
  preparePickedLogo,
  type LogoCandidate,
  type LogoCropRect,
} from "@/lib/partnerLogo";
import { privateFileScope } from "@/lib/privateFileScope";
import { useOrganizationMembers } from "@/store/organizationMembers";
import { useSession } from "@/store/session";

const statuses = {
  pending: { label: "Waiting for GRIDGO review", tone: "warning", icon: "clock" },
  approved: { label: "Approved", tone: "success", icon: "circle-check" },
  rejected: { label: "Rejected", tone: "error", icon: "circle-x" },
} as const;

export function PartnerLogo({ partnership }: { partnership: Partnership }) {
  const { version, logoReview, logoFileId } = partnership;
  const [phase, setPhase] = useState<"idle" | "picking" | "submitting">("idle");
  const [error, setError] = useState("");
  const [draft, setDraft] = useState<{
    candidate: LogoCandidate;
    version: number;
    current: () => boolean;
  } | null>(null);
  const pending = useRef(false);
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
  const busy = phase !== "idle";

  const choose = async () => {
    const owner = useSession.getState().user?.id;
    if (!owner || pending.current) return;
    const current = privateFileScope(() => mounted.current && owner === useSession.getState().user?.id);
    pending.current = true;
    setPhase("picking");
    setError("");
    try {
      // Keep the current frame and zoom until we have a usable replacement.
      const picked = await pickLogoSource();
      if (!current() || !picked) return;
      if ("error" in picked) return setError(picked.error);
      const prepared = await preparePickedLogo(picked.asset);
      if (!current()) return;
      if ("error" in prepared) return setError(prepared.error);
      setDraft({ candidate: prepared.candidate, version, current });
    } catch {
      if (current()) setError(LOGO_LIBRARY_REFUSED);
    } finally {
      pending.current = false;
      if (mounted.current) setPhase("idle");
    }
  };

  const confirmCrop = async (crop: LogoCropRect, untouched: boolean) => {
    if (!draft || pending.current) return;
    const { current, candidate } = draft;
    const changed = () => {
      setDraft(null);
      setError("Your partnership changed. Check the latest review before uploading again.");
    };
    // A decision can arrive while the picker, crop or file upload is open.
    // Never use a newer version to submit a crop from the previous review.
    const superseded = () => (useOrganizationMembers.getState().partnership?.version ?? version) !== draft.version;
    if (!current() || draft.version !== version || superseded()) return changed();
    pending.current = true;
    setPhase("submitting");
    setError("");
    let revokeExport: (() => void) | undefined;
    try {
      const exported = await exportCroppedLogo(candidate, crop, { untouched });
      if ("revoke" in exported) revokeExport = exported.revoke;
      if (!current()) return;
      if (superseded()) return changed();
      if ("error" in exported) return setError(exported.error);
      upload.current = uploadFile(exported.asset, "organization_logo");
      const file = await upload.current.done;
      if (!current()) return;
      if (superseded()) return changed();
      const submitted = await submitPartnerLogo(file.fileId, draft.version);
      if (!current()) return;
      setDraft(null);
      useOrganizationMembers.setState((s) =>
        s.partnership?.version === draft.version
          ? { partnership: { ...s.partnership, ...submitted } }
          : {},
      );
      await useOrganizationMembers.getState().loadPartnership();
    } catch (failure) {
      if (!current()) return;
      const code = refusal(failure);
      if (code === "organization_partner_stale" || code === "organization_partner_required") {
        changed();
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
      pending.current = false;
      if (mounted.current) setPhase("idle");
    }
  };

  const closeCrop = () => {
    // A submitted upload continues on the card even if the sheet is dismissed.
    if (draft && !pending.current) setError("");
    setDraft(null);
  };

  return (
    <View className="gg-card gap-3">
      <View className="flex-row items-center gap-3">
        <OrgTile entry={partnership} size={52} />
        <Text accessibilityRole="header" className="min-w-0 flex-1 text-h3 text-text-primary">Organization logo</Text>
      </View>
      {logoReview && statuses[logoReview.status] ? (
        <View className="items-start"><StatusChip {...statuses[logoReview.status]} /></View>
      ) : null}
      {logoReview?.status === "pending" ? (
        <Text className="text-body text-text-secondary">A new upload replaces this submission.</Text>
      ) : (
        <Text className="text-body text-text-secondary">{LOGO_CARD_GUIDE}</Text>
      )}
      {logoReview?.status === "rejected" && logoReview.reason ? (
        <Text className="text-body text-text-primary">{logoReview.reason}</Text>
      ) : null}
      {logoFileId && logoReview && logoReview.fileId !== logoFileId ? (
        <Text className="text-caption text-text-secondary">
          Your approved logo stays visible until a replacement is approved.
        </Text>
      ) : null}
      {error && !draft ? <ProblemLine message={error} /> : null}
      <PrimaryButton
        label={phase === "picking" ? "Opening photos…" : busy ? "Submitting…" : logoReview || logoFileId ? "Upload new logo" : "Upload logo"}
        busy={busy}
        disabled={busy}
        onPress={choose}
      />
      <LogoCropModal
        candidate={draft?.candidate ?? null}
        saving={phase === "submitting"}
        picking={phase === "picking"}
        error={error}
        onCancel={closeCrop}
        onChooseAnother={choose}
        onConfirm={confirmCrop}
      />
    </View>
  );
}
