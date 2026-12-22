import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { ChevronLeft } from "lucide-react-native";
import { useCallback, useEffect, useRef } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";

import { GroupNotice } from "@/components/express/GroupNotice";
import { PrintSticker } from "@/components/PrintSticker";
import { Screen } from "@/components/Screen";
import { SkeletonBlock, SkeletonLine } from "@/components/Skeleton";
import { useThemeColors } from "@/hooks/useTheme";
import { useServerNow } from "@/hooks/useVoucherClock";
import { clockTime, firstName, peopleLine, timeLeft } from "@/lib/expressGroup";
import { useExpressGroup } from "@/store/expressGroup";
import { usePendingGroupInvite } from "@/store/pendingGroupInvite";

/**
 * An invite link, opened (gridgo-client#450). Who invited you, what it is
 * for, how long is left, then one button. A full, closed, checked-out or
 * cancelled group says so in one calm line.
 */
export default function JoinGroupScreen() {
  const router = useRouter();
  const colors = useThemeColors();
  const params = useLocalSearchParams<{ token?: string }>();
  const token = typeof params.token === "string" ? params.token.trim() : "";
  const busy = useExpressGroup((state) => state.busy === "join");
  const error = useExpressGroup((state) => state.error);
  const now = useServerNow(1000);
  const read = useExpressGroup((state) => (state.invite?.token === token ? state.invite : null)) ?? { status: "loading" as const };
  const load = useCallback(() => {
    if (token) void useExpressGroup.getState().readInvite(token);
  }, [token]);

  const currentToken = useRef<string | null>(null);
  useEffect(() => {
    currentToken.current = token;
    load();
    return () => { currentToken.current = null; };
  }, [load, token]);
  // This is the invite a signed-out link was holding; it has been opened.
  useEffect(() => {
    if (token && usePendingGroupInvite.getState().token === token) usePendingGroupInvite.getState().clear();
  }, [token]);

  // Already in this group: straight to it.
  const memberOf = read.status === "member" ? read.groupId : null;
  useEffect(() => {
    if (memberOf) router.replace({ pathname: "/express/group/[id]", params: { id: memberOf } });
  }, [memberOf, router]);

  const join = async () => {
    if (!token) return;
    const group = await useExpressGroup.getState().join(token);
    if (group && currentToken.current === token) router.replace({ pathname: "/express/group/[id]", params: { id: group.id } });
  };

  const headerEscape = !router.canGoBack() ? (
    <Stack.Screen
      options={{
        headerLeft: () => (
          <Pressable
            onPress={() => router.replace("/(tabs)/home")}
            accessibilityRole="button"
            accessibilityLabel="Back to Home"
            hitSlop={12}
            className="flex-row items-center gap-1 pr-3"
          >
            <ChevronLeft size={24} color={colors.textPrimary} strokeWidth={2} />
            <Text className="text-body-lg text-text-primary">Home</Text>
          </Pressable>
        ),
      }}
    />
  ) : null;

  if (!token) {
    return (
      <GroupNotice header={headerEscape} icon="invite" title="Invite missing" body="Ask the host for a new link."
        action="Print on your own" onPress={() => router.replace("/express")} />
    );
  }

  if (read.status === "loading" || read.status === "member") {
    return (
      <Screen edges={["bottom"]}>
        {headerEscape}
        <View className="gg-page gap-3 pt-6" accessibilityRole="progressbar" accessibilityLabel="Opening the invite">
          <SkeletonBlock className="h-48" />
          <SkeletonLine width="w-2/3" height="h-6" />
        </View>
      </Screen>
    );
  }

  if (read.status !== "ready") {
    const closed = read.status === "closed";
    return (
      <GroupNotice
        header={headerEscape}
        icon="invite"
        title={closed ? "This group is closed" : "Invite not opened"}
        body={read.message}
        action={closed ? "Print on your own" : "Try again"}
        onPress={closed ? () => router.replace("/express") : load}
      />
    );
  }

  const invite = read.invite;
  const left = timeLeft(invite.closesAt, now);
  const host = firstName(invite.hostName);
  if (!left && !busy) {
    return (
      <GroupNotice
        header={headerEscape}
        icon="clock"
        title="This group is closed"
        body="Time to add files ran out. Ask the host for a new invite."
        action="Print on your own"
        onPress={() => router.replace("/express")}
      />
    );
  }

  const delivery = invite.fulfillmentMode === "delivery";
  const closing = clockTime(invite.closesAt);
  const joinLabel = host.length > 14 ? "Join group" : `Join ${host}'s group`;

  return (
    <Screen edges={["bottom"]}>
      {headerEscape}
      <ScrollView contentContainerClassName="gg-page gap-5 pb-8 pt-5">
        <View className="flex-row items-center gap-3">
          <PrintSticker name="invite" size={52} />
          <View className="min-w-0 flex-1 gap-1">
            <Text className="text-h3 font-bold text-text-primary" accessibilityRole="header">{host} invited you</Text>
            <Text className="text-body text-text-secondary">{peopleLine(invite.people)} in so far</Text>
          </View>
        </View>
        <View className="gg-card flex-row flex-wrap items-center gap-3">
          <View style={{ flexGrow: 1, flexBasis: 128, maxWidth: "100%" }}>
            <Text className="text-body font-bold text-text-primary">Time to add files</Text>
            {closing ? <Text className="text-caption text-text-secondary">Until {closing}</Text> : null}
          </View>
          <Text
            className="text-h2 font-bold text-text-primary"
            accessibilityLabel={left ? `${left} left to add files` : "Closed"}
            style={{ fontVariant: ["tabular-nums"] }}
          >
            {left ?? "0:00"}
          </Text>
        </View>
        <View className="gap-4">
          <View className="flex-row items-start gap-3">
            <PrintSticker name="wallet" size={34} />
            <View className="min-w-0 flex-1 gap-1">
              <Text className="text-body font-bold text-text-primary">{delivery ? "One delivery to the host" : "Pickup by the host"}</Text>
              <Text className="text-body text-text-secondary">
                {host} pays GRIDGO. Review your share{delivery ? ", including delivery," : ""} before checkout and repay the host outside the app.
              </Text>
            </View>
          </View>
          <View className="flex-row items-start gap-3">
            <PrintSticker name="shield" size={34} />
            <View className="min-w-0 flex-1 gap-1">
              <Text className="text-body font-bold text-text-primary">Your files stay private</Text>
              <Text className="text-body text-text-secondary">{host} cannot open them.</Text>
            </View>
          </View>
        </View>
      </ScrollView>
      <View className="gap-2 border-t border-outline-subtle bg-surface px-4 pb-2 pt-2">
        {error ? <Text className="text-caption text-error" accessibilityRole="alert">{error}</Text> : null}
        <Pressable
          onPress={() => void join()}
          disabled={busy || !left}
          accessibilityRole="button"
          accessibilityState={{ disabled: busy || !left, busy }}
          className={busy || !left ? "gg-btn-primary gg-disabled" : "gg-btn-primary"}
        >
          <Text className="text-center text-button text-action-yellow-on">{busy ? "Joining…" : joinLabel}</Text>
        </Pressable>
      </View>
    </Screen>
  );
}
