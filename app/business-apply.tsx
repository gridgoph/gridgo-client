import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Text, View } from "react-native";

import { ApplicationFlow } from "@/components/application/ApplicationFlow";
import { FormScreen } from "@/components/FormScreen";
import { PrimaryButton } from "@/components/PrimaryButton";
import { SecondaryButton } from "@/components/SecondaryButton";
import { StatusChip } from "@/components/StatusChip";
import { businessApplication } from "@/lib/accountProfile";
import { isApprovedOrganization, ORGANIZATIONS_ROUTE } from "@/lib/organization";
import { ApplicationUnavailable, OfficerApplication } from "@/components/application/OfficerApplication";
import { useSession } from "@/store/session";

/**
 * Applying for an organization or business account (gridgo-client#163), or —
 * with `?mode=first_officer` — an approved organization verifying the officer
 * it never had to name before (#164).
 *
 * This is a **client** account upgrade. It is not an application to become a
 * print shop: suppliers exist by invitation from Operations and have an app of
 * their own, and nothing here goes near that.
 */
export default function BusinessApplyScreen() {
  const params = useLocalSearchParams<{ mode?: string }>();
  const user = useSession((s) => s.user);
  const loading = useSession((s) => s.loading);
  const signingOut = useSession((s) => s.signingOut);
  const application = businessApplication(user);
  // Opening the form again from the pending card is a deliberate choice, so it
  // is held for this visit only.
  const [editingCase, setEditingCase] = useState<string>();
  const caseKey = `${user?.id}:${application?.id}:${application?.version}`;

  if (!user || signingOut || (user.accountStatus && user.accountStatus !== "active") || application?.status === "suspended") {
    return <ApplicationUnavailable loading={!user && loading} />;
  }

  if (params.mode === "first_officer") {
    return <OfficerApplication mode="first_officer" />;
  }

  // Live approval also ends an edit opened from the pending card.
  if (application?.status === "approved") {
    return <ApprovedApplication organization={isApprovedOrganization(user)} />;
  }

  if (application?.status === "pending" && editingCase !== caseKey) {
    return <PendingApplication onCorrect={() => setEditingCase(caseKey)} />;
  }
  if (user.accountType === "organization" && (application?.status === "rejected" || application?.status === "pending")) {
    return <OfficerApplication mode="correction" />;
  }

  return <ApplicationFlow key={user.id} mode="apply" onDone={() => router.back()} />;
}

function ApprovedApplication({ organization }: { organization: boolean }) {
  const destination = organization ? ORGANIZATIONS_ROUTE : "/(tabs)/account";

  return (
    <FormScreen>
      <View className="gg-page gap-6 pb-16 pt-4">
        <Text className="text-h2 text-text-primary" accessibilityRole="header" accessibilityLiveRegion="polite">
          Application approved
        </Text>
        {organization ? (
          <Text className="text-body-lg text-text-secondary">
            Your organization is ready. You can now view its statements.
          </Text>
        ) : null}
        <PrimaryButton
          label={organization ? "Open organization" : "Back to account"}
          onPress={() => router.dismissTo(destination)}
        />
      </View>
    </FormScreen>
  );
}

/**
 * The application is with Operations. Says what that means for ordering, and
 * keeps one way back in: applications sent before documents were asked for
 * cannot be approved until they are sent again with the checklist.
 */
function PendingApplication({ onCorrect }: { onCorrect: () => void }) {
  return (
    <FormScreen>
      <View className="gg-page gap-8 pb-16 pt-4">
        <View className="gap-3">
          <StatusChip tone="info" label="With Operations" icon="clock" />
          <Text className="text-h2 text-text-primary" accessibilityRole="header">
            Application sent
          </Text>
          <Text className="text-body text-text-secondary">
            You can keep ordering. We’ll send an alert when Operations finishes the review.
          </Text>
        </View>
        <View className="gap-3">
          <Text className="text-body text-text-secondary">
            Need to update a document? Sending again replaces this application.
          </Text>
          <PrimaryButton label="Back to account" onPress={() => router.back()} />
          <SecondaryButton label="Open the application" onPress={onCorrect} />
        </View>
      </View>
    </FormScreen>
  );
}
