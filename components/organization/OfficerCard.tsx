import { router } from "expo-router";
import { PrintSticker } from "@/components/PrintSticker";
import { Text, View } from "react-native";

import { PrimaryButton } from "@/components/PrimaryButton";
import { SecondaryButton } from "@/components/SecondaryButton";
import { StatusChip } from "@/components/StatusChip";
import type { ClientOrganization } from "@/lib/api";
import {
  confirmOfficerQuestion,
  manilaDay,
  officerState,
} from "@/lib/organization";

/**
 * The officer of record (gridgo-client#164): the one verified person who
 * answers for the organization, and whose name prints on invoices and
 * statements for orders placed while they hold it.
 *
 * The name is the heading because it is the fact a treasurer is checking.
 * Every state is said in words beside its chip — handover pending, handover
 * not approved, no officer yet — so nothing rests on colour.
 */
export function OfficerCard({ organization }: { organization: ClientOrganization | null }) {
  const state = officerState(organization);
  const officer = organization?.currentOfficer ?? null;

  if (state === "no_officer") {
    return (
      <View className="gg-card gap-3" testID="officer-card">
        <Text className="text-body font-bold text-text-primary">Officer of record</Text>
        <Text className="text-h3 text-text-primary">No verified officer yet</Text>
        <Text className="text-body text-text-secondary">
          Verify whose name appears on invoices and statements.
        </Text>
        {organization?.actions.includes("submit_application") ? <PrimaryButton
          label="Verify your officer"
          onPress={() => router.push({ pathname: "/business-apply", params: { mode: "first_officer" } })}
        /> : null}
      </View>
    );
  }

  const verified = manilaDay(officer?.verifiedAt ?? officer?.startedAt);
  const nextCheck = manilaDay(organization?.nextConfirmationAt);

  return (
    <View className="gg-card gap-4" testID="officer-card">
      <View className="flex-row flex-wrap items-center justify-between gap-2">
        <Text className="text-body font-bold text-text-primary">Officer of record</Text>
        {state === "handover_pending" ? (
          <StatusChip tone="info" label="Change with Operations" icon="clock" />
        ) : state === "handover_rejected" ? (
          <StatusChip tone="error" label="Change not approved" icon="circle-x" />
        ) : state === "confirmation_due" ? (
          <StatusChip tone="warning" label="Check due" icon="triangle-alert" />
        ) : (
          <StatusChip tone="success" label="Verified" icon="circle-check" />
        )}
      </View>

      <View className="flex-row items-center gap-3">
        <PrintSticker name="id" size={42} />
        <View className="min-w-0 flex-1 gap-0.5">
          <Text className="text-h3 text-text-primary">
            {officer?.fullName ?? "—"}
          </Text>
          <Text className="text-caption text-text-muted">
            {verified ? `Verified ${verified}` : "Verified by Operations"}
            {nextCheck && state !== "handover_pending" ? ` · Next check ${nextCheck}` : ""}
          </Text>
        </View>
      </View>

      {state === "handover_pending" ? (
        <Text className="text-body text-text-secondary">
          {officer?.fullName} stays the officer of record until they approve the change. You can still order.
        </Text>
      ) : state === "handover_rejected" ? (
        <Text className="text-body text-text-secondary">
          {officer?.fullName} remains the officer.{organization?.actions.includes("change_officer") ? " Review what needs updating." : ""}
        </Text>
      ) : null}

      {state === "handover_pending" || !organization?.actions.includes("change_officer") ? null : (
        <SecondaryButton
          label={state === "handover_rejected" ? "Review officer change" : "Change officer"}
          onPress={() => router.push("/officer-handover")}
        />
      )}
    </View>
  );
}

/**
 * The quarterly question (gridgo-client#165), answered in one tap. "No" is
 * the handover, because a different officer has to verify, not just be named.
 */
export function OfficerReminderCard({
  organization,
  confirming,
  error,
  onConfirm,
}: {
  organization: ClientOrganization | null;
  confirming: boolean;
  error: string | null;
  onConfirm: () => void;
}) {
  const name = organization?.currentOfficer?.fullName ?? "your officer";
  return (
    <View className="gap-4 rounded-card border border-warning bg-surface p-4" testID="officer-reminder">
      <StatusChip tone="warning" label="Quarterly check" icon="triangle-alert" />
      <View className="gap-2">
        <Text className="text-h3 text-text-primary" accessibilityRole="header">
          Is {name} still your officer?
        </Text>
        <Text className="text-body text-text-secondary">
          Confirm the name for your invoices and statements.
        </Text>
      </View>
      {error ? <Text className="text-body text-error">{error}</Text> : null}
      <View className="gap-3">
        <PrimaryButton
          label={confirming ? "Confirming…" : confirmOfficerQuestion(organization)}
          disabled={confirming}
          busy={confirming}
          onPress={onConfirm}
        />
        {organization?.actions.includes("change_officer") ? <SecondaryButton
          label="No, change officer"
          disabled={confirming}
          onPress={() => router.push("/officer-handover")}
        /> : null}
      </View>
    </View>
  );
}
