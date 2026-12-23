import { router, useFocusEffect } from "expo-router";
import { ArrowLeft, ChevronRight } from "lucide-react-native";
import { useCallback } from "react";
import { BackHandler, ScrollView, Text, useWindowDimensions, View } from "react-native";
import { Pressable } from "@/components/Pressable";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { EmptyState } from "@/components/EmptyState";
import { HomeCategoryIcon } from "@/components/HomeCategoryIcon";
import { ErrorState } from "@/components/ErrorState";
import { tabScreenContentPadding } from "@/components/GridgoTabBar";
import { OfficerCard, OfficerReminderCard } from "@/components/organization/OfficerCard";
import {
  PeriodSelector,
  StatementLedger,
  StatementSummary,
} from "@/components/organization/StatementParts";
import { AccountPartnerRows } from "@/components/organization/AccountPartner";
import { Segments } from "@/components/organization/MemberParts";
import { OrgTile } from "@/components/MemberParts";
import { MEMBERS_ROUTE } from "@/lib/organizationMembers";
import { useOrganizationMembers } from "@/store/organizationMembers";
import { ScreenHeader } from "@/components/ScreenHeader";
import { SecondaryButton } from "@/components/SecondaryButton";
import { SkeletonBlock, SkeletonList } from "@/components/Skeleton";
import { StatusChip } from "@/components/StatusChip";
import { TabScreen } from "@/components/TabScreen";
import { useThemeColors } from "@/hooks/useTheme";
import { formatRelativeTime } from "@/lib/relativeTime";
import {
  isApprovedOrganization,
  officerState,
  ORGANIZATION_NOTICE_TYPE,
  periodRange,
} from "@/lib/organization";
import { useNotifications } from "@/store/notifications";
import { useOrganization, useOwnOrganization } from "@/store/organization";
import { useSession } from "@/store/session";
import { requestedPeriod, useOwnStatement, useStatements } from "@/store/statements";

/**
 * The Organizations tab (gridgo-client#160): everything that belongs to an
 * approved organization rather than to one order — the officer who answers
 * for it, the quarterly check, notices from Operations, and the spend
 * statement a treasurer takes to a meeting.
 *
 * Account offers it to approved organizations; this screen checks again,
 * because a deep link does not go through Account. It is a tab route kept out
 * of the bar, so it carries its own way back to Account — the bar lights
 * Account while it is open, and Android's Back returns there too.
 */
export default function OrganizationsScreen() {
  const user = useSession((s) => s.user);
  const organization = useOwnOrganization();
  const orgStatus = useOrganization((s) => s.status);
  const orgError = useOrganization((s) => s.error);
  const confirming = useOrganization((s) => s.confirming);
  const confirmError = useOrganization((s) => s.confirmError);
  const justConfirmed = useOrganization((s) => s.justConfirmed);
  const section = useStatements((s) => s.section);
  const setSection = useStatements((s) => s.setSection);
  const notices = useNotifications((s) => s.items).filter((item) => item.type === ORGANIZATION_NOTICE_TYPE);
  const tabPad = tabScreenContentPadding(useSafeAreaInsets().bottom);
  const approved = isApprovedOrganization(user, organization);

  useFocusEffect(
    useCallback(() => {
      // A hidden tab's Back would otherwise fall through to Home.
      const back = BackHandler.addEventListener("hardwareBackPress", () => {
        setSection("overview");
        router.navigate(ACCOUNT_ROUTE);
        return true;
      });
      return () => back.remove();
    }, [setSection]),
  );

  useFocusEffect(
    useCallback(() => {
      void useOrganization.getState().load();
    }, []),
  );

  if (!approved && user?.accountType === "organization" && !organization &&
      (orgStatus === "idle" || orgStatus === "loading" || orgStatus === "failed")) {
    return (
      <TabScreen>
        <View className="gg-page gap-4 pt-2">
          <OrganizationHeader onBack={() => router.navigate(ACCOUNT_ROUTE)} />
          {orgStatus === "failed" ? (
            <ErrorState label="Organization not loaded" body={orgError ?? "Try again when you’re online."}
              onRetry={() => void useOrganization.getState().load()} />
          ) : <SkeletonList count={3} />}
        </View>
      </TabScreen>
    );
  }

  if (!approved) {
    return (
      <TabScreen>
        <ScrollView className="gg-screen">
          <View className="gg-page gap-6 pt-4" style={{ paddingBottom: tabPad }}>
            <OrganizationHeader onBack={() => router.navigate(ACCOUNT_ROUTE)} />
            <EmptyState
              title="For approved organizations"
              body="Your officer, notices and statements appear here after approval."
            />
          </View>
        </ScrollView>
      </TabScreen>
    );
  }

  const state = officerState(organization);
  return (
    <TabScreen>
      <ScrollView className="gg-screen" showsVerticalScrollIndicator={false}>
        <View className="gg-page gap-4 pt-2" style={{ paddingBottom: tabPad + 20 }}>
          <OrganizationHeader onBack={() => {
            setSection("overview");
            router.navigate(ACCOUNT_ROUTE);
          }} />
          <OrganizationIdentity
            name={organization?.name || user?.orgName || "Your organization"}
            school={organization?.school}
            logoFileId={organization?.logoFileId}
          />
          <Segments<"overview" | "statements">
            value={section}
            onChange={setSection}
            options={[{ value: "overview", label: "Overview" }, { value: "statements", label: "Statements" }]}
          />
          {section === "statements" ? <Statements /> : (
            <View className="gap-4">
              {organization?.confirmationRequestedAt && organization.actions.includes("confirm_officer") && state !== "handover_pending" ? (
                <OfficerReminderCard
                  organization={organization}
                  confirming={confirming}
                  error={confirmError}
                  onConfirm={() => void useOrganization.getState().confirm()}
                />
              ) : null}
              {justConfirmed && !organization?.confirmationRequestedAt && organization?.currentOfficer ? (
                <StatusChip
                  tone="success"
                  label={`${organization?.currentOfficer?.fullName ?? "Officer"} confirmed`}
                  icon="circle-check"
                />
              ) : null}

              <AccountPartnerRows />
              {(orgStatus === "idle" || orgStatus === "loading") && !organization ? (
                <SkeletonBlock className="h-40 w-full rounded-card" />
              ) : orgStatus === "failed" ? (
                <ErrorState
                  label="Officer not loaded"
                  body={orgError ?? "GRIDGO could not read your organization."}
                  onRetry={() => void useOrganization.getState().load()}
                />
              ) : (
                <OfficerCard organization={organization} />
              )}

              {notices.length ? <Notices items={notices.slice(0, 3)} /> : null}
            </View>
          )}
        </View>
      </ScrollView>
    </TabScreen>
  );
}

function Statements() {
  const { width, fontScale } = useWindowDimensions();
  const stack = width - 40 < 224 * fontScale;
  const statements = useStatements();
  const statement = useOwnStatement();
  const customLabel =
    statements.kind === "custom" && requestedPeriod(statements)
      ? periodRange(statements.customFrom, statements.customTo)
      : null;

  useFocusEffect(useCallback(() => {
    void useStatements.getState().load();
  }, []));

  return (
    <View className="gap-4">
      <PeriodSelector
        kind={statements.kind}
        customLabel={customLabel}
        onChange={(kind) => {
          if (kind === "custom") {
            router.push("/statement-period");
            return;
          }
          statements.setKind(kind);
        }}
      />

      {statements.status === "failed" ? (
        <ErrorState
          label="Statement not loaded"
          body={statements.error ?? "GRIDGO could not read this statement."}
          onRetry={() => void statements.load()}
        />
      ) : !statement || statements.status === "loading" ? (
        <View className="gap-3">
          <SkeletonBlock className="h-56 w-full rounded-card" />
          <SkeletonList count={2} />
        </View>
      ) : (
        <>
          <StatementSummary statement={statement} />
          <View className={stack ? "gap-2" : "flex-row gap-3"}>
            <View className={stack ? undefined : "flex-1"}>
              <SecondaryButton
                busy={statements.exporting === "pdf"}
                label={statements.exporting === "pdf" ? "Preparing…" : "Export PDF"}
                disabled={Boolean(statements.exporting)}
                onPress={() => void statements.exportAs("pdf")}
              />
            </View>
            <View className={stack ? undefined : "flex-1"}>
              <SecondaryButton
                busy={statements.exporting === "csv"}
                label={statements.exporting === "csv" ? "Preparing…" : "Export CSV"}
                disabled={Boolean(statements.exporting)}
                onPress={() => void statements.exportAs("csv")}
              />
            </View>
          </View>
          {statements.exportNotice ? (
            <Text
              accessibilityLiveRegion="polite"
              className={
                statements.exportNotice.tone === "error"
                  ? "text-caption text-error"
                  : "text-caption text-success"
              }
            >
              {statements.exportNotice.message}
            </Text>
          ) : null}
          {statement.orders.length ? <StatementLedger key={`${statement.period.from}:${statement.period.to}`} rows={statement.orders} /> : null}
        </>
      )}
    </View>
  );
}

function OrganizationIdentity({ name, school, logoFileId }: {
  name: string;
  school?: string | null;
  logoFileId?: string | null;
}) {
  const summary = useOrganizationMembers((s) => s.partner === "live" ? s.summary : null);
  const colors = useThemeColors();
  return (
    <View className="overflow-hidden rounded-card bg-action-yellow">
      <View className="flex-row items-center gap-3 p-4">
        <OrgTile entry={{ label: name, logoFileId }} size={52} />
        <View className="min-w-0 flex-1 gap-0.5">
          <Text className="text-h2 text-action-yellow-on" accessibilityRole="header">{name}</Text>
          {school ? <Text className="text-caption text-action-yellow-on">{school}</Text> : null}
        </View>
      </View>
      {summary ? (
        <Pressable onPress={() => router.push(MEMBERS_ROUTE)}
          accessibilityRole="button" accessibilityHint="Review your members and join requests"
          className="gg-touch flex-row items-center gap-2 px-4 py-2"
          style={({ pressed }) => ({ backgroundColor: colors.actionYellowOn + (pressed ? "30" : "12") })}
        >
          <View className="min-w-0 flex-1 flex-row flex-wrap items-center justify-between gap-x-3 gap-y-1">
            <Text className="text-caption font-bold text-action-yellow-on">
              {summary.memberCount === 1 ? "1 member" : `${summary.memberCount} members`}
              {summary.requestCount ? ` · ${summary.requestCount} waiting` : ""}
            </Text>
            <Text className="text-caption text-action-yellow-on">{summary.term.label}</Text>
          </View>
          <ChevronRight size={16} color={colors.actionYellowOn} aria-hidden />
        </Pressable>
      ) : null}
    </View>
  );
}

/** Notices Operations sent this organization, newest first. They also sit in Notifications. */
function Notices({ items }: { items: { id: string; title: string; body: string; at: string }[] }) {
  return (
    <View className="gap-3">
      <View className="flex-row items-center gap-2">
        <HomeCategoryIcon glyph="megaphone" express={false} size={30} />
        <Text className="min-w-0 flex-1 text-h3 text-text-primary" accessibilityRole="header">From Operations</Text>
      </View>
      <View className="gg-card-flush">
        {items.map((item, index) => (
          <View
            key={item.id}
            className={
              index === items.length - 1
                ? "flex-row gap-3 px-4 py-3"
                : "flex-row gap-3 border-b border-outline-subtle px-4 py-3"
            }
          >
            <View className="min-w-0 flex-1 gap-1">
              <View className="flex-row flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
                <Text className="text-body font-medium text-text-primary">{item.title}</Text>
                <Text className="text-caption text-text-muted">{formatRelativeTime(item.at)}</Text>
              </View>
              <Text className="text-body text-text-secondary">{item.body}</Text>
            </View>
          </View>
        ))}
      </View>
    </View>
  );
}

const ACCOUNT_ROUTE = "/(tabs)/account" as const;

function OrganizationHeader({ onBack }: { onBack: () => void }) {
  const colors = useThemeColors();
  return (
    <ScreenHeader>
      <View className="-ml-2 flex-row items-center gap-2">
        <Pressable onPress={onBack} accessibilityRole="button" accessibilityLabel="Back to Account"
          className="gg-touch items-center justify-center">
          <ArrowLeft size={22} color={colors.textPrimary} aria-hidden />
        </Pressable>
        <Text accessibilityRole="header" className="min-w-0 flex-1 text-h3 text-text-primary" numberOfLines={1} adjustsFontSizeToFit>Organization</Text>
      </View>
    </ScreenHeader>
  );
}
