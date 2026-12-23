import { useFocusEffect } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { ActivityIndicator, AppState, ScrollView, Text, View } from "react-native";
import Svg, { Path } from "react-native-svg";

import { OrgTile } from "@/components/MemberParts";
import { Pressable } from "@/components/Pressable";
import { Screen } from "@/components/Screen";
import { SecondaryButton } from "@/components/SecondaryButton";
import { claimSlip } from "@/constants/theme";
import { usePreventScreenCaptureOnFocus } from "@/hooks/usePreventScreenCaptureOnFocus";
import { ApiError } from "@/lib/api";
import { canShowCard, currentMemberships, isMonthly, leftLine, memberSinceLabel, orgName, percentOff, upToLine } from "@/lib/memberships";
import { issueMemberCard, type Membership } from "@/lib/membershipsApi";
import { encodeQr, qrPath } from "@/lib/qr";
import { useMemberships, useOwnMemberships } from "@/store/memberships";

type Issued = Awaited<ReturnType<typeof issueMemberCard>>["card"];

type CardPerkDisplay = { badge: string | null; active: boolean; uses: string | null };

/**
 * What the card shows for a perk: discount badge, plus monthly cap and remaining uses when capped.
 * A monthly perk that is paused keeps its count, as My orgs does, and says it is paused: the
 * badge is outlined, since a perk that will not apply today is not a call to action.
 */
function memberCardPerk(perk: Issued["perk"]): CardPerkDisplay | null {
  if (!perk) return null;
  if (isMonthly(perk)) {
    if (!Number.isSafeInteger(perk.left) || perk.left < 0) return null;
    const active = perk.available && perk.left > 0;
    const paused = !perk.available && perk.left > 0;
    return {
      badge: percentOff(perk).toUpperCase(),
      active,
      uses: paused ? `Paused · ${leftLine(perk)}` : leftLine(perk),
    };
  }
  const amountMinor = (perk as { amountMinor?: unknown }).amountMinor;
  if (
    typeof amountMinor === "number" &&
    Number.isSafeInteger(amountMinor) &&
    amountMinor > 0 &&
    perk.available &&
    perk.left > 0
  ) {
    return { badge: upToLine({ amountMinor }), active: true, uses: null };
  }
  return null;
}

/** Tokens live only on the focused screen. Issuing another invalidates the old one. */
function LiveCard({ membership }: { membership: Membership }) {
  const [card, setCard] = useState<Issued | null>(null);
  const [error, setError] = useState("");
  const retry = useRef<(() => Promise<void>) | null>(null);
  const id = membership.id;
  useFocusEffect(useCallback(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let generation = 0;
    const clear = () => {
      generation++;
      clearTimeout(timer);
      setCard(null);
    };
    const refresh = async () => {
      clear();
      if (AppState.currentState === "background" || AppState.currentState === "inactive") return;
      const mine = generation;
      setError("");
      const started = Date.now();
      try {
        const { serverTime, card: next } = await issueMemberCard(id);
        if (mine !== generation) return;
        // Account for time spent in transit without trusting the phone's wall clock.
        const ttl = Math.min(60_000, Date.parse(next.expiresAt) - Date.parse(serverTime));
        const left = ttl - Math.max(0, Date.now() - started);
        if (!(left > 0) || next.status !== "active" || next.membershipId !== id || !/^[\w-]{43}$/.test(next.token)) {
          setError("This code is unavailable. Request a fresh code.");
          return;
        }
        setCard(next);
        timer = setTimeout(refresh, left);
      } catch (failure) {
        if (mine !== generation) return;
        if (failure instanceof ApiError && failure.status === 404) {
          setError("This membership no longer has a card.");
          void useMemberships.getState().load();
        } else setError("Could not refresh your code. Check your connection.");
      }
    };
    retry.current = refresh;
    void refresh();
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") void refresh();
      else clear();
    });
    return () => {
      retry.current = null;
      subscription.remove();
      clear();
    };
  }, [id]));

  if (error) return (
    <View className="gg-card gap-3">
      <Text className="text-body text-text-primary" accessibilityRole="alert">{error}</Text>
      <SecondaryButton label="Try again" onPress={() => void retry.current?.()} />
    </View>
  );
  if (!card) return <ActivityIndicator accessibilityLabel="Refreshing member card" />;
  const matrix = encodeQr(card.token, { ecl: "M" });
  const extent = matrix.size + 8;
  const perkView = memberCardPerk(card.perk);
  return (
    <View className="gap-4 rounded-[26px] bg-member-card p-5">
      <View className="flex-row flex-wrap items-center gap-x-3 gap-y-2" testID="member-card-header">
        <OrgTile entry={card} size={46} />
        <View className="min-w-[120px] flex-1">
          <Text className="text-body-lg font-bold text-slip-paper">{orgName(card)}</Text>
          <Text className="text-caption text-member-muted">GRIDGO partner org</Text>
        </View>
        <Text className="text-caption font-bold text-action-yellow">GRIDGO</Text>
      </View>
      <View className="aspect-square w-full max-w-[320px] self-center overflow-hidden rounded-card bg-slip-paper"
        accessible accessibilityRole="image" accessibilityLabel={`Member QR for ${orgName(card)}`}>
        <Svg width="100%" height="100%" viewBox={`0 0 ${extent} ${extent}`}>
          <Path d={qrPath(matrix, 4)} fill={claimSlip.ink} />
        </Svg>
      </View>
      <View className="gap-3">
        <View className="min-w-0">
          <Text className="text-h3 text-slip-paper">{card.name}</Text>
          <Text className="text-caption text-member-muted">
            Member ID {card.membershipId} · Active until {memberSinceLabel(membership.term.endsOn)}
          </Text>
        </View>
        {perkView ? (
          <View className="flex-row flex-wrap items-center gap-x-2 gap-y-1" testID="member-card-perk">
            {perkView.badge ? (
              <View className={perkView.active
                ? "rounded-pill bg-action-yellow px-3 py-1"
                : "rounded-pill border border-member-muted px-3 py-1"}>
                <Text className={perkView.active
                  ? "text-caption font-bold text-action-yellow-on"
                  : "text-caption font-bold text-member-muted"}>
                  {perkView.badge}
                </Text>
              </View>
            ) : null}
            {perkView.uses ? (
              <Text className="shrink text-caption font-medium text-slip-paper">{perkView.uses}</Text>
            ) : null}
          </View>
        ) : null}
      </View>
    </View>
  );
}

export default function MemberCardScreen() {
  usePreventScreenCaptureOnFocus("member-card");
  const memberships = useOwnMemberships();
  const [selected, select] = useState<string>();
  const error = useMemberships((s) => s.error);
  const unavailable = useMemberships((s) => s.unavailable);
  const load = useMemberships((s) => s.load);
  useFocusEffect(useCallback(() => { void load(); }, [load]));
  const orgs = currentMemberships(memberships ?? []).filter((m) => m.status !== "expired");
  const active = orgs.find((m) => m.id === selected && canShowCard(m)) ?? orgs.find(canShowCard);
  return (
    <Screen edges={["bottom"]}>
      <ScrollView className="gg-screen">
        <View className="gg-page gap-4 pb-10 pt-4">
          {active && !unavailable ? (
            <>
              <LiveCard key={active.id} membership={active} />
              {/* A picker only when there is something to pick: the card already names a member's one org. */}
              {orgs.length > 1 ? <View className="flex-row flex-wrap gap-2">
                {orgs.map((org) => (
                  <Pressable key={org.id} accessibilityRole="button" disabled={!canShowCard(org)}
                    accessibilityState={{ selected: org === active, disabled: !canShowCard(org) }}
                    onPress={() => select(org.id)}
                    className={org === active ? "gg-chip min-h-9 bg-accent" : "gg-chip min-h-9 border-outline"}>
                    <Text className={org === active ? "text-caption font-bold text-accent-on" : "text-caption text-text-secondary"}>
                      {orgName(org)}{org.status === "pending" ? " · pending" : ""}
                    </Text>
                  </Pressable>
                ))}
              </View> : null}
              <View className="gg-card gap-2">
                <Text className="text-body-lg font-bold text-text-primary">Show this at events</Text>
                <Text className="text-body text-text-secondary">
                  Officers and GRIDGO booth staff scan this QR to confirm your membership. It changes every 60 seconds and works once. Keep it private.
                </Text>
              </View>
            </>
          ) : error ? (
            <View className="gap-3">
              <Text className="text-body text-error" accessibilityRole="alert">{error}</Text>
              <SecondaryButton label="Try again" onPress={() => void load()} />
            </View>
          ) : memberships || unavailable ? (
            <Text className="text-body text-text-secondary">No active member cards available.</Text>
          ) : <ActivityIndicator accessibilityLabel="Loading memberships" />}
        </View>
      </ScrollView>
    </Screen>
  );
}
