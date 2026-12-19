import { useLiveRefresh } from "@/hooks/useLiveRefresh";
import { usePlatformSettings } from "@/store/platformSettings";
import { INVITE_FRIEND_ROW_DETAIL, inviteFriendOn } from "@/lib/inviteFriend";
import { useUser } from "@clerk/expo";
import { router, useFocusEffect } from "expo-router";
import { Award, ChevronRight, QrCode, UserPlus } from "lucide-react-native";
import { Children, cloneElement, isValidElement, useCallback, useState, type ReactElement, type ReactNode } from "react";
import { ScrollView, Text, View } from "react-native";
import { Pressable } from "@/components/Pressable";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { TabScreen } from "@/components/TabScreen";
import { ClientMonogram } from "@/components/ClientMonogram";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { FoundingTesterChip } from "@/components/FoundingTesterCard";
import { ProofTearLine, ProofTicket, useProofTicketColors } from "@/components/ProofTicket";
import { useOrganizationMembers } from "@/store/organizationMembers";
import { MemberChip, OrgTile } from "@/components/MemberParts";
import { tabScreenContentPadding } from "@/components/GridgoTabBar";
import { AccountPartnerBadge, AccountPartnerRows } from "@/components/organization/AccountPartner";
import { ScreenHeader } from "@/components/ScreenHeader";
import { SecondaryButton } from "@/components/SecondaryButton";
import { useThemeColors } from "@/hooks/useTheme";
import {
  accountHeadline,
  accountSubName,
  businessApplicationPending,
  canApplyAsBusiness,
} from "@/lib/accountProfile";
import type { ClientOrganization } from "@/lib/api";
import { canInvite, foundingTesterView, INVITE_ROUTE, INVITE_TITLE, progressLine } from "@/lib/foundingTester";
import { officerState, ORGANIZATIONS_ROUTE } from "@/lib/organization";
import { MY_FILES_ROUTE } from "@/lib/myFiles";
import { activeMemberships, canShowCard, currentMemberships, MEMBER_CARD_ROUTE, MY_ORGS_ROUTE, myOrgsLine } from "@/lib/memberships";
import { QUOTES_ROUTE } from "@/lib/quoteRequests";
import { SAMPLES_ROUTE } from "@/lib/sampleFirst";
import { PRIORITIES_ROUTE, priorityLabel } from "@/lib/priorities";
import { accountTypeOption } from "@/lib/signup";
import { canJoinOrgs, useMemberships, useOwnMatches, useOwnMemberships } from "@/store/memberships";
import { useIsApprovedOrganization, useOwnOrganization } from "@/store/organization";
import { usePriorities } from "@/store/priorities";
import { useInstallationSettled } from "@/store/foundingTester";
import { useSession } from "@/store/session";
import { useTour } from "@/store/tour";
import { useVouchers } from "@/store/vouchers";
import { useServerNow } from "@/hooks/useVoucherClock";
import { VOUCHERS_ROUTE, walletSummary } from "@/lib/vouchers";
import { claimOffer, claimRowLine } from "@/lib/promotions";
import { usePromotions } from "@/store/promotions";
import { startHowToOrder } from "@/components/ExpressGuideOverlay";

/**
 * The client's own account.
 *
 * Deliberately short. A screen that lists every setting at once is a screen
 * people scan instead of read, so it leads with the one fact that changes what
 * this account can do — who GRIDGO thinks it is — and puts everything routine
 * one clear tap away, grouped by what it is about.
 *
 * Recognition over recall: every destination says what is behind it in a line,
 * so a client chooses from what they can see rather than remembering where a
 * setting lives. And the one action that undoes the session asks first — a
 * phone gets handed around, and signing out by accident on a Saturday means
 * finding a password on a Saturday.
 *
 * The connection this app is using is deliberately not here. It was a card
 * carrying a URL no client can act on, sitting in the same column as the
 * things they can — and reading as though the app might be pointed somewhere
 * else. The build knows its own API; a client does not need to.
 */
export default function AccountScreen() {
  const inviteFriendLive = usePlatformSettings((state) => inviteFriendOn(state.settings));
  const { user: clerkUser } = useUser();
  const user = useSession((s) => s.user);
  const logout = useSession((s) => s.logout);
  const refresh = useSession((s) => s.refresh);
  const ranking = usePriorities((s) => s.ranking);
  const colors = useThemeColors();
  const ticket = useProofTicketColors();
  const tabPad = tabScreenContentPadding(useSafeAreaInsets().bottom);
  const [confirmingSignOut, setConfirmingSignOut] = useState(false);
  const approvedOrganization = useIsApprovedOrganization();
  const organization = useOwnOrganization();

  /*
   * Read the account again every time this screen comes back into view.
   *
   * The name on this card is GRIDGO's, and the two screens that change it are
   * one tap away — so the moment a client is most likely to look at this card
   * is the moment straight after changing it. Trusting whatever the session
   * held on the way out is how a client applies as a business, comes back, and
   * finds "Personal account" still sitting here.
   */
  useLiveRefresh(["identity", "approvals"], refresh, { refreshOnFocus: false });

  const loadVouchers = useVouchers((s) => s.load);
  const vouchers = useVouchers((s) => s.list);
  const now = useServerNow(60_000);
  const loadPromotions = usePromotions((s) => s.load);
  const offer = claimOffer(usePromotions((s) => s.data));
  const memberships = useOwnMemberships();
  const memberMatches = useOwnMatches();
  const membershipsUnavailable = useMemberships((s) => s.unavailable);
  const loadMemberships = useMemberships((s) => s.load);
  const partner = useOrganizationMembers((s) => s.partner === "live" ? s.summary : null);
  const officerLogo = useOrganizationMembers((s) => s.partner !== "none" ? organization?.logoFileId : null);
  const orgs = currentMemberships(memberships ?? []);
  const showCards = orgs.some(canShowCard);
  const activeMember = activeMemberships(memberships ?? []);

  useFocusEffect(
    useCallback(() => {
      void refresh();
      void loadVouchers();
      void loadPromotions();
      void loadMemberships();
    }, [refresh, loadVouchers, loadPromotions, loadMemberships]),
  );

  const headline = accountHeadline(user);
  const subName = accountSubName(user);
  const typeLabel = accountTypeOption(user?.accountType ?? "individual").label;
  const applicationPending = businessApplicationPending(user);
  const foundingTester = foundingTesterView(user);
  // Invites wait until GRIDGO has heard which installation this is (or failed to).
  const installationSettled = useInstallationSettled();
  // Clerk always serves an imageUrl, including the generated initials avatar.
  // `hasImage` is what tells a real photo from that placeholder — same rule
  // as Your details. RN Image draws it; the picker is not on this screen.
  const photoUrl = clerkUser?.hasImage ? (clerkUser.imageUrl ?? null) : null;

  return (
    <TabScreen>
      <ScrollView className="gg-screen" showsVerticalScrollIndicator={false}>
        <View className="gg-page gap-6 pt-4" style={{ paddingBottom: tabPad }}>
          <ScreenHeader title="Account" />

          {/*
            Identity first, and the way into correcting it. Drawn directly on
            the page with no heavy outer box (Proof, gg-client-design-1219/15).
          */}
          <View className="gap-3">
            <Pressable
              onPress={() => router.push("/account-details")}
              accessibilityRole="button"
              // Not "Your details": the row below leads to the same screen, and
              // two controls answering to one name is a screen reader offering a
              // choice that is not one. The header is the account; the row is the
              // form that changes it.
              accessibilityLabel="Your account"
              accessibilityHint="Opens your details — name, number and organisation name"
              className="flex-row items-center gap-3 py-1"
              style={({ pressed }) => (pressed ? { opacity: 0.7 } : undefined)}
            >
              {approvedOrganization && (partner || officerLogo) ? (
                <OrgTile entry={partner ?? { label: headline, logoFileId: officerLogo }} size={56} />
              ) : (
                <ClientMonogram name={headline} size={52} imageUrl={photoUrl} />
              )}
              <View className="min-w-0 flex-1 gap-0.5">
                <Text className="text-h3 font-bold text-text-primary" numberOfLines={2}>
                  {headline}
                </Text>
                {subName ? (
                  <Text className="text-body text-text-secondary" numberOfLines={1}>
                    {subName}
                  </Text>
                ) : null}
                <Text className="text-caption text-text-muted" numberOfLines={1}>
                  {user?.email || "—"}
                </Text>
              </View>
              <ChevronRight
                size={20}
                color={colors.textMuted}
                aria-hidden
              />
            </Pressable>
            <View className="flex-row flex-wrap gap-2">
              <View className="gg-chip border-outline bg-surface">
                <Text className="text-caption text-text-secondary">{typeLabel} account</Text>
              </View>
              {applicationPending ? (
                <View className="gg-chip border-outline bg-surface">
                  <Text className="text-caption text-text-secondary">Application pending</Text>
                </View>
              ) : null}
              <AccountPartnerBadge />
              {/*
                The Founding Tester label, once GRIDGO has stamped it. The
                client's own: no shop or rider app reads this projection.
              */}
              {foundingTester?.kind === "earned" ? <FoundingTesterChip label={foundingTester.label} /> : null}
              {/* Each org that has this person as a member today (#475). */}
              {activeMember.map((membership) => (
                <MemberChip key={membership.id} label={membership.label} logoFileId={membership.logoFileId} />
              ))}
            </View>
          </View>

          {showCards && !membershipsUnavailable ? (
            <ProofTicket testID="account-member-ticket" compact>
              <Pressable
                onPress={() => router.push(MEMBER_CARD_ROUTE)}
                accessibilityRole="button"
                accessibilityLabel="Member card"
                accessibilityHint="Your own QR for events and booths"
                style={({ pressed }) => ({
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 12,
                  minHeight: 48,
                  opacity: pressed ? 0.75 : 1,
                })}
              >
                <View className="min-w-0 flex-1 gap-0.5">
                  <Text className="text-h3 font-bold" style={{ color: ticket.ink }}>
                    Member card
                  </Text>
                  <Text className="text-caption" style={{ color: ticket.inkMuted }}>
                    Your own QR for events and booths
                  </Text>
                </View>
                <QrCode size={36} color={ticket.ink} strokeWidth={1.75} aria-hidden />
              </Pressable>
              <ProofTearLine spacing={10} />
              <Pressable
                onPress={() => router.push(MY_ORGS_ROUTE)}
                accessibilityRole="button"
                accessibilityLabel="My orgs"
                accessibilityHint={myOrgsLine(orgs, memberMatches)}
                style={({ pressed }) => ({
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 10,
                  minHeight: 44,
                  opacity: pressed ? 0.75 : 1,
                })}
              >
                <View className="flex-row">
                  {orgs.slice(0, 2).map((entry, i) => (
                    <View
                      key={entry.id}
                      style={
                        i
                          ? { marginLeft: -6, borderRadius: 999, borderWidth: 2, borderColor: ticket.surface }
                          : { borderRadius: 999, borderWidth: 2, borderColor: ticket.surface }
                      }
                    >
                      <OrgTile entry={entry} size={26} round />
                    </View>
                  ))}
                </View>
                <Text className="text-body font-bold" style={{ color: ticket.ink }}>
                  My orgs
                </Text>
                <Text
                  className="min-w-0 flex-1 text-caption"
                  style={{ color: ticket.inkMuted }}
                  numberOfLines={2}
                >
                  {myOrgsLine(orgs, memberMatches)}
                </Text>
                <ChevronRight size={18} color={ticket.inkMuted} aria-hidden />
              </Pressable>
            </ProofTicket>
          ) : null}

          {/*
            Organizations lives here, not in the tab bar: a fifth tab pushed the
            centre "+" off the middle. Same gate the tab had — an approved
            organization, or one mid-handover with a verified officer — and the
            same screen behind it, so every link to it still works.
          */}
          {approvedOrganization ? (
            <View className="gap-2">
              <Text className="text-overline text-text-muted">YOUR ORGANIZATION</Text>
              <AccountPartnerRows />
              <RowGroup label="Your organization">
                {/*
                  The officer of record, on the account it answers for (#164).
                  The detail is the name itself, so a treasurer can check it
                  without opening anything; Organizations holds the rest.
                */}
                <DestinationRow
                  title="Officer of record"
                  detail={officerRowDetail(organization)}
                  onPress={() => router.navigate(ORGANIZATIONS_ROUTE)}
                />
                <DestinationRow
                  title="Organizations"
                  detail={`${organization?.name || user?.orgName || "Your organization"} · statements, the officer and notices from Operations`}
                  onPress={() => router.navigate(ORGANIZATIONS_ROUTE)}
                />
              </RowGroup>
            </View>
          ) : null}

          {/*
            Founding User folded to one hairline row opening the full checklist
            screen (`/founding-tester`), with Invite a friend right beneath it
            on the first screen (Proof, gg-client-design-1219/15).
          */}
          {foundingTester?.kind === "missions" || (canInvite(user) && installationSettled) ? (
            <View className="border-y border-outline-subtle">
              {foundingTester?.kind === "missions" ? (
                <Pressable
                  testID="founding-tester-row"
                  onPress={() => router.push("/founding-tester")}
                  accessibilityRole="button"
                  accessibilityLabel="Become a Founding User"
                  accessibilityHint={`${progressLine(foundingTester)}. Open your Founding User steps`}
                  className="gg-touch flex-row items-center gap-3 py-3.5"
                  style={({ pressed }) => (pressed ? { opacity: 0.7 } : undefined)}
                >
                  <Award size={20} color={colors.textPrimary} strokeWidth={1.75} aria-hidden />
                  <View className="min-w-0 flex-1 gap-1">
                    <Text className="text-body-lg font-medium text-text-primary">
                      Become a Founding User
                    </Text>
                    <View className="flex-row flex-wrap items-center gap-2">
                      <Text className="text-caption text-text-muted">
                        {progressLine(foundingTester)}
                      </Text>
                      <View className="flex-row gap-1" aria-hidden>
                        {foundingTester.steps.map((step, i) => (
                          <View
                            key={step.key}
                            style={{
                              width: 12,
                              height: 3,
                              borderRadius: 2,
                              backgroundColor:
                                i < foundingTester.doneCount ? colors.accent : colors.outline,
                            }}
                          />
                        ))}
                      </View>
                    </View>
                  </View>
                  <ChevronRight size={20} color={colors.textMuted} aria-hidden />
                </Pressable>
              ) : null}
              {canInvite(user) && installationSettled ? (
                <View className={foundingTester?.kind === "missions" ? "border-t border-outline-subtle" : undefined}>
                  <DestinationRow
                    inset
                    leading={<UserPlus size={20} color={colors.textPrimary} strokeWidth={1.75} aria-hidden />}
                    title={INVITE_TITLE}
                    detail={
                      inviteFriendLive
                        ? INVITE_FRIEND_ROW_DETAIL
                        : "Share your link. When a friend finishes all five steps, you can each get a voucher"
                    }
                    onPress={() => router.push(INVITE_ROUTE)}
                  />
                </View>
              ) : null}
            </View>
          ) : null}

          <View className="gap-1">
            <Text className="text-overline text-text-muted">YOUR ACCOUNT</Text>
            <RowGroup label="Your account">
              <DestinationRow
                title="Your details"
                detail="Your name, number, and the email you sign in with"
                onPress={() => router.push("/account-details")}
              />
              <DestinationRow
                title="Saved Places"
                detail="Home, Work, and the spots you drop off to"
                onPress={() => router.push("/saved-places")}
              />
              {/*
                The artwork the client chose to keep (gridgo-client#334). Only
                files ticked "Save to My files" are here; everything else
                follows the 30-day rule.
              */}
              {/* Custom signage and 3D printing quotes (gridgo-api#226). */}
              <DestinationRow
                title="My quotes"
                detail="Custom signage and 3D printing, priced by shops"
                onPress={() => router.push(QUOTES_ROUTE)}
              />
              {/* Samples paid for before a batch, and the batch each one holds (gridgo-api#222). */}
              <DestinationRow
                title="My samples"
                detail="Samples you ordered, and the batch each one holds at a set price"
                onPress={() => router.push(SAMPLES_ROUTE)}
              />
              <DestinationRow
                title="My files"
                detail="Artwork you saved to use again, kept until you delete it"
                onPress={() => router.push(MY_FILES_ROUTE)}
              />
              {/*
                The voucher wallet (gridgo-api#204). The line is the wallet's
                own state — what is there and when the next one runs out — so a
                tester can see it without opening anything. While a launch offer
                waits to be redeemed, the line says that instead.
              */}
              <DestinationRow
                title="Vouchers"
                detail={offer ? claimRowLine(offer) : walletSummary(vouchers, now)}
                onPress={() => router.push(VOUCHERS_ROUTE)}
              />
              {/* Orgs this person belongs to (#475). An organization account joins none, but keeps one it already held. */}
              {(canJoinOrgs(user) || orgs.length) && !showCards && !membershipsUnavailable ? (
                <DestinationRow
                  title="My orgs"
                  detail={myOrgsLine(memberships ?? [], memberMatches)}
                  onPress={() => router.push(MY_ORGS_ROUTE)}
                />
              ) : null}
              {/*
                Offered only while the account is still personal. After the
                upgrade the row has nothing left to do, and the identity card
                above already says Business — leaving it up would invite a client
                to apply for what they already are.
              */}
              {approvedOrganization ? null : applicationPending ? (
                <DestinationRow
                  title="Account application"
                  detail="With Operations for review. You keep ordering as you do now until they decide"
                  onPress={() => router.push("/business-apply")}
                />
              ) : canApplyAsBusiness(user) ? (
                <DestinationRow
                  title={
                    (user?.accountType ?? "individual") === "individual"
                      ? "Register an organization or business"
                      : `Verify your ${user?.accountType === "business" ? "business" : "organization"}`
                  }
                  detail="Send your documents to Operations. Approved organizations get a discount on every order"
                  onPress={() => router.push("/business-apply")}
                />
              ) : null}
              {/*
                What GRIDGO matches on lives here, with the account it belongs
                to, and nowhere else. It was on Settings; two homes for one
                setting is two places to look and one of them always out of date.
              */}
              <DestinationRow
                title="What GRIDGO matches on"
                detail={
                  ranking
                    ? ranking.map((entry) => priorityLabel(entry)).join(" · ")
                    : "Put quality, speed and distance in your order"
                }
                onPress={() =>
                  router.push({
                    pathname: PRIORITIES_ROUTE,
                    params: { returnTo: "account" },
                  })
                }
              />
              <DestinationRow
                title="Settings"
                detail="Theme, and the introduction to GRIDGO"
                onPress={() => router.push("/settings")}
              />
            </RowGroup>
          </View>

          <View className="gap-2">
            <Text className="text-overline text-text-muted">HELP</Text>
            <RowGroup label="Help">
              {/*
                Goes to the Operations desk as a chat message, so the reply turns
                up in Chat like any other — the line says so, because a report
                that vanishes into a form is one nobody sends twice.
              */}
              {/*
                The first-order tour, again. It starts on Home, so the row takes
                the client there — the one navigation the tour ever does, and
                only because they asked for it.
              */}
              {/* How to order (client#441): the Express guide, from its first tip on Home. */}
              <DestinationRow
                title="How to order"
                detail="Print a document in under a minute"
                onPress={() => startHowToOrder(router)}
              />
              {user ? (
                <DestinationRow
                  title="Replay the tour"
                  detail="A short walk from Home to checkout, one tip per screen"
                  onPress={() => {
                    useTour.getState().replay(user.id);
                    router.navigate("/(tabs)/home");
                  }}
                />
              ) : null}
              <DestinationRow
                title="Report a problem"
                detail="Tell GRIDGO support what went wrong. They reply in Chat"
                onPress={() => router.push("/report-problem")}
              />
            </RowGroup>
          </View>

          {/*
            The documents GRIDGO works by, and what a client can ask about
            their own data — read from the API, so a newly published version
            is here without an app update. Deleting the account is one of the
            asks on Your data, still behind a check that it is really the
            account holder asking.
          */}
          <View className="gap-2">
            <Text className="text-overline text-text-muted">PRIVACY</Text>
            <RowGroup label="Privacy">
              <DestinationRow
                title="Legal & Privacy"
                detail="Terms of Service, Privacy Notice and the policies GRIDGO works by"
                onPress={() => router.push("/legal")}
              />
              <DestinationRow
                title="Your data"
                detail="See, correct or delete the personal data GRIDGO holds about you"
                onPress={() => router.push("/privacy")}
              />
            </RowGroup>
          </View>

          <View className="pt-2">
            <SecondaryButton label="Sign out" onPress={() => setConfirmingSignOut(true)} />
          </View>
        </View>
      </ScrollView>

      <ConfirmDialog
        visible={confirmingSignOut}
        question="Sign out of GRIDGO on this phone?"
        body="Your orders and history stay with GRIDGO. You will need your email and password to get back in, and no updates about your jobs will reach this phone until you do."
        confirmLabel="Sign out"
        cancelLabel="Stay signed in"
        tone="destructive"
        onConfirm={() => {
          setConfirmingSignOut(false);
          // `logout` drops the user synchronously. Replace immediately so the
          // ranking screen cannot paint while Clerk is still leaving.
          void logout();
          router.replace("/(auth)/welcome");
        }}
        onCancel={() => setConfirmingSignOut(false)}
      />
    </TabScreen>
  );
}

/** The officer row's line: the name, and anything open about it. */
function officerRowDetail(organization: ClientOrganization | null): string {
  const name = organization?.currentOfficer?.fullName;
  switch (officerState(organization)) {
    case "no_officer":
      return "No verified officer yet. Verify one so their name goes on invoices";
    case "handover_pending":
      return `${name} · a change of officer is with Operations`;
    case "confirmation_due":
      return `${name} · confirm they are still the officer`;
    default:
      return `${name} · printed on invoices and statements`;
  }
}

/**
 * One destination, and a line saying what is behind it.
 *
 * The line is not decoration: it is what lets a client choose from the screen
 * instead of remembering the app. Where the row's content is a value they set
 * — the match ranking — the line is that value, so the setting can be read
 * without opening it.
 */
/**
 * Hairline-divided list on the page (Proof, gg-client-design-1219/15): rows
 * sit directly on the canvas with quiet dividers rather than heavy boxes.
 */
function RowGroup({ label, children }: { label: string; children: ReactNode }) {
  const rows = Children.toArray(children).filter((child) => isValidElement(child));
  return (
    <View testID={`account-group-${label}`}>
      {rows.map((row, index) => (
        <View key={(row as ReactElement).key ?? index} className={index > 0 ? "border-t border-outline-subtle" : undefined}>
          {cloneElement(row as ReactElement<{ inset?: boolean }>, { inset: true })}
        </View>
      ))}
    </View>
  );
}

function DestinationRow({
  title,
  detail,
  onPress,
  inset = false,
  leading,
}: {
  leading?: ReactNode;
  title: string;
  detail: string;
  onPress: () => void;
  /** Inside a `RowGroup`: plain hairline row without its own card border. */
  inset?: boolean;
}) {
  const colors = useThemeColors();

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityHint={detail}
      className={
        inset
          ? "gg-touch flex-row items-center gap-3 py-3.5"
          : "gg-touch flex-row items-center gap-3 rounded-card border border-outline bg-surface px-4 py-3"
      }
      style={({ pressed }) => (pressed ? { opacity: 0.7 } : undefined)}
    >
      {leading}
      <View className="min-w-0 flex-1 gap-0.5">
        <Text className="text-body-lg font-medium text-text-primary">{title}</Text>
        <Text className="text-caption text-text-muted" numberOfLines={2}>
          {detail}
        </Text>
      </View>
      <ChevronRight
        size={20}
        color={colors.textMuted}
        aria-hidden
      />
    </Pressable>
  );
}
