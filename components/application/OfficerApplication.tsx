import { router } from "expo-router";
import { useEffect } from "react";
import { View } from "react-native";

import { ApplicationFlow } from "@/components/application/ApplicationFlow";
import { EmptyState } from "@/components/EmptyState";
import { ErrorState } from "@/components/ErrorState";
import { FormScreen } from "@/components/FormScreen";
import { SkeletonList } from "@/components/Skeleton";
import { businessApplication } from "@/lib/accountProfile";
import { isApprovedOrganization } from "@/lib/organization";
import { useOrganization, useOwnOrganization } from "@/store/organization";
import { useSession } from "@/store/session";

export function ApplicationUnavailable({ loading = false, pending = false }: { loading?: boolean; pending?: boolean }) {
  return (
    <FormScreen>
      <View className="gg-page pt-4">
        {loading ? (
          <View accessibilityRole="progressbar" accessibilityLabel="Checking application">
            <SkeletonList count={2} />
          </View>
        ) : (
          <EmptyState
            title={pending ? "Officer change in review" : "Application unavailable"}
            body={pending ? "Your current officer stays on record until approval." : "Check your account for available actions."}
            actionLabel="Back to account"
            onAction={() => router.dismissTo("/(tabs)/account")}
          />
        )}
      </View>
    </FormScreen>
  );
}

/** A link can arrive before Account reads the record. Resolve the active
 * officer and the API's allowed actions before collecting any documents. */
export function OfficerApplication({ mode }: { mode: "handover" | "first_officer" | "correction" }) {
  const user = useSession((s) => s.user);
  const loading = useSession((s) => s.loading);
  const signingOut = useSession((s) => s.signingOut);
  const organization = useOwnOrganization();
  const status = useOrganization((s) => s.status);
  const error = useOrganization((s) => s.error);
  const load = useOrganization((s) => s.load);
  const application = businessApplication(user);
  const eligible = user?.accountType === "organization" && !signingOut &&
    (!user.accountStatus || user.accountStatus === "active") && !!application && application.status !== "suspended";
  const stale = !!application && !!organization && (
    organization.approvalCase?.id !== application.id ||
    organization.approvalCase.version < application.version
  );

  useEffect(() => {
    if (eligible && (status === "idle" || (stale && status === "ready"))) void load();
  }, [eligible, load, stale, status]);

  if (!user && loading) return <ApplicationUnavailable loading />;
  if (!eligible) return <ApplicationUnavailable />;
  if (status === "failed" || (status === "ready" && stale)) {
    return (
      <FormScreen>
        <View className="gg-page pt-4">
          <ErrorState label="Organization not loaded" body={error ?? "Refresh the officer details to continue."} onRetry={() => void load()} />
        </View>
      </FormScreen>
    );
  }
  if (status !== "ready") return <ApplicationUnavailable loading />;
  if (!organization || !organization.approvalCase) return <ApplicationUnavailable />;

  const current = organization.approvalCase.status;
  if (mode === "correction" && current !== "pending" && current !== "rejected") return <ApplicationUnavailable />;
  if (mode === "handover" && current === "pending") return <ApplicationUnavailable pending />;
  const handover = !!organization.currentOfficer;
  if (mode === "first_officer" && (handover || current !== "approved")) return <ApplicationUnavailable />;
  if (mode === "handover" && !handover) return <ApplicationUnavailable />;
  if (!organization.actions.includes(handover ? "change_officer" : "submit_application")) return <ApplicationUnavailable />;
  if (current === "suspended" || ((handover || mode === "first_officer") && !isApprovedOrganization(user, organization))) {
    return <ApplicationUnavailable />;
  }

  return (
    <ApplicationFlow
      key={user.id}
      mode={handover ? "handover" : mode === "first_officer" ? mode : "apply"}
      organization={organization}
      onDone={() => router.back()}
    />
  );
}
