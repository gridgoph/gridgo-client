import { router, useFocusEffect } from "expo-router";
import { useCallback } from "react";
import { Text, useWindowDimensions, View } from "react-native";

import { Pressable } from "@/components/Pressable";
import { PrintSticker } from "@/components/PrintSticker";
import { PartnerBadge } from "@/components/organization/MemberParts";
import { useLiveRefresh } from "@/hooks/useLiveRefresh";
import { EVENTS_ROUTE, MEMBER_INVITE_ROUTE, MEMBERS_ROUTE, membersRowDetail, PARTNERSHIP_ROUTE, partnershipRowDetail } from "@/lib/organizationMembers";
import { useOrganizationMembers } from "@/store/organizationMembers";
import { useSession } from "@/store/session";

/**
 * What a partner organization has on Account (gridgo-client#474): the badge by
 * its name, and the way to its members and partnership. GRIDGO's answer decides
 * whether any of it is there, so an account that is not a partner sees nothing.
 */

/** The badge beside the account chips, while GRIDGO's partnership has it. */
export function AccountPartnerBadge() {
  const shown = useOrganizationMembers((s) => s.partner === "live" && Boolean(s.partnership?.benefits.badge));
  return shown ? <PartnerBadge /> : null;
}

/** Read the partner-only actions again on focus, including after reviewing a request. */
export function AccountPartnerRows() {
  const { width, fontScale } = useWindowDimensions();
  const wrap = width - 40 < fontScale * 264;
  const partner = useOrganizationMembers((s) => s.partner);
  const summary = useOrganizationMembers((s) => s.summary);
  const partnership = useOrganizationMembers((s) => s.partnership);
  const isOrganization = useSession((s) => s.user?.accountType === "organization");

  const load = useCallback(async () => {
    if (useSession.getState().user?.accountType !== "organization") return;
    const store = useOrganizationMembers.getState();
    await Promise.all([store.loadSummary(), store.loadPartnership()]);
  }, []);

  useLiveRefresh(["identity"], load, { refreshOnFocus: false });
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  if (!isOrganization || partner !== "live") return null;
  const actions = [
    { icon: "members", label: "Members", title: "Members", route: MEMBERS_ROUTE, detail: membersRowDetail(summary) },
    { icon: "invite", label: "Invite", title: "Invite members", route: MEMBER_INVITE_ROUTE, detail: "QR, invite link and member list" },
    { icon: "events", label: "Events", title: "Events", route: EVENTS_ROUTE, detail: "Orders and statements by event" },
    { icon: "certificate", label: "Partner", title: "Partnership", route: PARTNERSHIP_ROUTE, detail: partnershipRowDetail(partnership) },
  ] as const;
  return (
    <View testID="account-partner-rows" className="flex-row flex-wrap items-start py-1">
      {actions.map(({ icon, title, label, route, detail }) => (
        <Pressable key={icon} onPress={() => router.push(route)}
          accessibilityRole="button" accessibilityLabel={title} accessibilityHint={detail}
          className={wrap ? "w-1/2 items-center gap-1 py-2" : "w-1/4 items-center gap-1 py-2"}
          style={({ pressed }) => pressed ? { opacity: 0.65 } : undefined}
        >
          <View>
            <PrintSticker name={icon} size={36} />
            {icon === "members" && !!summary?.requestCount ? (
              <View className="absolute left-7 -top-1 min-w-5 items-center rounded-pill border border-surface bg-action-yellow px-1">
                <Text className="text-caption font-bold text-action-yellow-on">{summary.requestCount > 99 ? "99+" : summary.requestCount}</Text>
              </View>
            ) : null}
          </View>
          <Text className="text-center text-caption font-medium text-text-primary">{label}</Text>
        </Pressable>
      ))}
    </View>
  );
}
