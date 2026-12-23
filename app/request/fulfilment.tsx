import { QuickActionIcon } from "@/components/QuickActionIcon";
import { PrintSticker } from "@/components/PrintSticker";
import { Check, ChevronRight, Plus } from "lucide-react-native";
import { useCallback, useRef, useState, type ReactNode } from "react";
import { ScrollView, Text, View } from "react-native";
import { Pressable } from "@/components/Pressable";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";

import { AddressDeletion, DeleteAddressButton } from "@/components/AddressDeletion";
import { ErrorState } from "@/components/ErrorState";
import { HubPickupPanel } from "@/components/HubPickupPanel";
import { MatchPrepNote } from "@/components/MatchPrepNote";
import { PrimaryButton } from "@/components/PrimaryButton";
import { Screen } from "@/components/Screen";
import { SkeletonLine } from "@/components/Skeleton";
import { useLiveRefresh } from "@/hooks/useLiveRefresh";
import { useThemeColors } from "@/hooks/useTheme";
import { nextAddresses, nextSettings } from "@/lib/requestStepPrefetch";
import * as api from "@/lib/api";
import type { ClientAddress, FulfilmentMode, OrderPoint } from "@/lib/api";
import { withoutRemoved } from "@/lib/addressDeletion";
import { userFacingError } from "@/lib/copy";
import { hubFeeLabel, hubPickupOf, hubPickupEnabled } from "@/lib/hubPickup";
import { prefetchMatch } from "@/lib/matchPrefetch";
import {
  FULFILMENT_CONTINUE_LABEL,
  PICKUP_CHOICE,
  deliveryChoice,
  fulfilmentBlurb,
  fulfilmentTitle,
} from "@/lib/requestFulfilment";
import { useAddressDeletion } from "@/store/addressDeletion";
import { useJobDeadline } from "@/store/jobDeadline";
import { useJobFulfilment, withJobFulfilment } from "@/store/jobFulfilment";
import { withJobRanking } from "@/store/orderRanking";
import { usePlatformSettings } from "@/store/platformSettings";

// A step that throws while drawing shows a way on instead of closing the app.
export { OrderFlowErrorBoundary as ErrorBoundary } from "@/components/OrderFlowErrorBoundary";

/**
 * Delivery or pick-up, asked straight after the date (gridgoph/gridgo-client#158).
 *
 * The match is measured from the answer — the client's door for a delivery,
 * GRIDGO Office for a pick-up — so it has to come before the match rather
 * than at checkout, where it used to sit after a press had already been chosen
 * without knowing where the job was going. Checkout reads it back and does not
 * ask again.
 *
 * The address is asked here and only here: never during onboarding. A saved
 * address is one tap; a new one goes through the same pin editor as everywhere
 * else (`app/request/where.tsx`).
 *
 * Pick-up shows the hub's hours and fee from GRIDGO's settings. Nothing is
 * assumed: no hours set reads as no hours set, and a zero fee reads "Free".
 */
export default function FulfilmentScreen() {
  const router = useRouter();
  const colors = useThemeColors();
  const { subcategory, category, purpose } = useLocalSearchParams<{
    subcategory?: string;
    category?: string;
    /** `quote`: chosen for a quote request's brief, which it returns to. */
    purpose?: string;
  }>();
  const forQuote = purpose === "quote";

  const held = useJobFulfilment((state) => state.choice);
  const setChoice = useJobFulfilment((state) => state.set);
  const settings = usePlatformSettings((state) => state.settings);
  const loadSettings = usePlatformSettings((state) => state.load);

  const [selectedMode, setMode] = useState<FulfilmentMode | null>(held?.fulfillmentMode ?? null);
  const pickupAvailable = hubPickupEnabled(settings);
  const mode = pickupAvailable ? selectedMode : "delivery";
  const [dropoff, setDropoff] = useState<OrderPoint | null>(
    held?.fulfillmentMode === "delivery" ? held.dropoff : null,
  );
  const [addresses, setAddresses] = useState<ClientAddress[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [attempted, setAttempted] = useState(false);

  const refreshSettings = useCallback(() => loadSettings({ refresh: true }), [loadSettings]);
  useLiveRefresh(["settings"], refreshSettings, { refreshOnFocus: false });

  // Fresh availability, hours and fee on every visit.
  useFocusEffect(useCallback(() => {
    void nextSettings.take("", refreshSettings).catch(() => undefined);
  }, [refreshSettings]));

  // Re-read on focus, so an address added on the pin editor is in the list
  // when the client comes back to choose it.
  const addressRead = useRef(0);
  const loadAddresses = useCallback(() => {
    const read = ++addressRead.current;
    return nextAddresses.take("", () => api.listAddresses())
      .then((list) => {
        if (read !== addressRead.current) return;
        setAddresses(list);
        setLoadError(null);
      })
      .catch((error) => {
        if (read !== addressRead.current) return;
        setAddresses((current) => current ?? []);
        setLoadError(
          userFacingError(error, "GRIDGO could not read your saved addresses. You can still add one."),
        );
      });
  }, []);
  useFocusEffect(
    useCallback(() => {
      void loadAddresses();
      const unsubscribe = useAddressDeletion.subscribe((state, previous) => {
        if (state.version !== previous.version) void loadAddresses();
      });
      return () => {
        unsubscribe();
        addressRead.current++;
      };
    }, [loadAddresses]),
  );

  // An address set on the pin editor comes back through the store. Adopted
  // during render, the way the listing sheet restores a line, so the new
  // address is selected on the first paint after coming back.
  const [seen, setSeen] = useState(held);
  if (seen !== held) {
    setSeen(held);
    if (held?.fulfillmentMode === "delivery" && held.dropoff) {
      setMode("delivery");
      setDropoff(held.dropoff);
    }
  }

  // A deleted address leaves the list at once, and stops being the pick if it
  // was one — adopted in render, before the re-read lands without it.
  const removed = useAddressDeletion((state) => state.removed);
  const deletions = useAddressDeletion((state) => state.version);
  const [seenDeletions, setSeenDeletions] = useState(deletions);
  if (seenDeletions !== deletions) {
    setSeenDeletions(deletions);
    if (dropoff && addresses?.some((address) => removed.includes(address.id) && samePoint(address.point, dropoff))) {
      setDropoff(null);
    }
  }
  const listed = addresses ? withoutRemoved(addresses, removed) : null;

  // Delivery with nothing picked yet starts on the client's default address,
  // the one they would have typed anyway.
  const fallback = listed?.find((address) => address.isDefault) ?? listed?.[0] ?? null;
  const chosen = dropoff ?? (fallback ? pointOf(fallback) : null);

  const hub = hubPickupOf(settings);
  const fee = hubFeeLabel(hub?.feeMinor);
  const loadingAddresses = mode === "delivery" && listed == null && !chosen;
  const needsAddress = mode === "delivery" && !chosen && listed?.length === 0;
  const firstAddress = !pickupAvailable && needsAddress && !loadError;
  const ready = mode === "pickup" || (mode === "delivery" && chosen != null);

  const addAddress = () =>
    router.push({
      pathname: "/request/where",
      params: { subcategory: subcategory ?? "", category: category ?? "", next: "fulfilment" },
    });

  const proceed = () => {
    // Delivery with nothing saved to choose from: the address is the next
    // thing to do, so the button goes there rather than scolding.
    if (needsAddress) {
      addAddress();
      return;
    }
    if (!ready) {
      setAttempted(true);
      return;
    }
    const choice = mode === "pickup" ? PICKUP_CHOICE : deliveryChoice(chosen as OrderPoint);
    setChoice(choice);
    // A quote's brief asked; it reads the choice back and nothing is matched.
    if (forQuote) {
      router.back();
      return;
    }
    // The match on the usual order starts now, while the client confirms or
    // re-ranks on the next step.
    if (subcategory) {
      prefetchMatch(
        withJobRanking(
          withJobFulfilment({ subcategoryCode: subcategory, deadline: useJobDeadline.getState().by }, null),
        ),
      );
    }
    router.push({
      pathname: "/request/rank",
      params: { subcategory: subcategory ?? "", category: category ?? "" },
    });
  };

  return (
    <Screen edges={["bottom"]}>
      <ScrollView
        overScrollMode="never"
        className="gg-screen flex-1"
        contentContainerClassName="gg-page grow pb-8 pt-2"
      >
        {forQuote ? null : <MatchPrepNote current="delivery" />}
        {firstAddress ? (
          <View className="grow items-center justify-center gap-3 py-6">
            <PrintSticker name="pin" size={80} />
            <Text className="text-center text-h2 text-text-primary" accessibilityRole="header">
              Where should we deliver?
            </Text>
            <Text className="max-w-[320px] text-center text-body-lg text-text-secondary">
              {forQuote
                ? "Pin your address so shops can quote for delivery."
                : "Pin your address to find a printer. Checkout shows the delivery fee based on distance."}
            </Text>
            <View className="mt-3 w-full">
              <PrimaryButton label="Add an address" onPress={addAddress} />
            </View>
          </View>
        ) : (
          <Text className="text-h2 text-text-primary" accessibilityRole="header">
            {pickupAvailable ? "How should it reach you?" : "Where should we deliver?"}
          </Text>
        )}

        {pickupAvailable ? (
          <View className="mt-4 gap-3" accessibilityRole="radiogroup" accessibilityLabel="Delivery or pick-up">
            <ChoiceRow
              icon={<QuickActionIcon name="track" disabled={false} size={38} />}
              title={fulfilmentTitle("delivery")}
              body={fulfilmentBlurb("delivery")}
              aside="Priced by zone"
              selected={mode === "delivery"}
              onPress={() => setMode("delivery")}
            />
            <ChoiceRow
              icon={<PrintSticker name="bag" size={38} />}
              title={fulfilmentTitle("pickup")}
              body={fulfilmentBlurb("pickup")}
              aside={fee}
              selected={mode === "pickup"}
              onPress={() => setMode("pickup")}
            />
          </View>
        ) : null}

        {mode === "delivery" ? (
          <View className="mt-5 gap-3">
            {pickupAvailable ? <Text className="text-overline text-text-muted">DELIVER TO</Text> : null}
            {loadError ? (
              <ErrorState label="Saved addresses" body={loadError} onRetry={() => void loadAddresses()} />
            ) : null}
            <AddressDeletion owner="fulfilment" />
            {listed == null ? (
              <View className="gg-card-flush gap-2 p-4" accessibilityLabel="Reading your addresses">
                <SkeletonLine width="w-1/3" />
                <SkeletonLine width="w-2/3" />
              </View>
            ) : !needsAddress ? (
              <View className="gg-card-flush">
                {[...listed, ...extraPoint(listed, dropoff)].map((address, index) => (
                  <AddressRow
                    key={address.id}
                    title={address.label}
                    line={address.addressLine.trim() === address.label.trim() ? "" : address.addressLine}
                    selected={chosen != null && samePoint(chosen, address.point)}
                    first={index === 0}
                    onPress={() => setDropoff(pointOf(address))}
                    remove={
                      address.id === EXTRA_POINT_ID ? null : (
                        <DeleteAddressButton owner="fulfilment" address={address} all={listed} />
                      )
                    }
                  />
                ))}
                <Pressable
                  onPress={addAddress}
                  accessibilityRole="button"
                  accessibilityLabel="Add a new address"
                  className="gg-touch flex-row items-center gap-3 border-t border-outline-subtle p-4"
                  style={({ pressed }) => (pressed ? { opacity: 0.7 } : undefined)}
                >
                  <Plus size={18} color={colors.textPrimary} strokeWidth={2.25} aria-hidden />
                  <Text className="min-w-0 flex-1 text-body font-medium text-text-primary">
                    Add a new address
                  </Text>
                  <ChevronRight size={16} color={colors.textMuted} strokeWidth={2} aria-hidden />
                </Pressable>
              </View>
            ) : null}
            {!firstAddress && !loadingAddresses ? (
              <Text className="text-body text-text-secondary">
                {forQuote
                  ? "Shops use this address to quote for delivery."
                  : "Checkout shows the delivery fee based on distance from the printer."}
              </Text>
            ) : null}
          </View>
        ) : null}

        {mode === "pickup" ? (
          <View className="mt-5 gap-3">
            <Text className="text-overline text-text-muted">COLLECT AT</Text>
            <HubPickupPanel hub={hub} showFee={false} />
          </View>
        ) : null}
      </ScrollView>

      {!firstAddress ? (
        <View className="gg-page gap-2 pb-2 pt-2">
          <PrimaryButton
            label={loadingAddresses ? "Loading addresses…" : needsAddress ? "Add an address" : forQuote ? "Use this" : FULFILMENT_CONTINUE_LABEL}
            disabled={loadingAddresses}
            onPress={proceed}
          />
          {attempted && !ready && !needsAddress && !loadingAddresses ? (
            <Text className="text-center text-caption text-error" accessibilityLiveRegion="polite">
              {mode ? "Choose an address." : "Choose delivery or pick-up."}
            </Text>
          ) : null}
        </View>
      ) : null}
    </Screen>
  );
}

function pointOf(address: ClientAddress): OrderPoint {
  return { lat: address.point.lat, lng: address.point.lng, label: address.addressLine || address.label };
}

function samePoint(left: OrderPoint, right: OrderPoint): boolean {
  return left.lat === right.lat && left.lng === right.lng;
}

const EXTRA_POINT_ID = "chosen-point";

/**
 * A point chosen on the pin editor that is not (yet) in the saved list — the
 * save may still be settling — drawn as its own row so the selection is seen.
 */
function extraPoint(addresses: ClientAddress[], dropoff: OrderPoint | null): ClientAddress[] {
  if (!dropoff || addresses.some((address) => samePoint(address.point, dropoff))) return [];
  return [
    {
      id: EXTRA_POINT_ID,
      label: "New address",
      addressLine: dropoff.label ?? "",
      point: dropoff,
      isDefault: false,
      version: 0,
      createdAt: "",
      updatedAt: "",
    },
  ];
}

/**
 * One of the two answers. Monochrome when chosen — an accent edge and a filled
 * mark — because the screen's one yellow is Continue.
 */
function ChoiceRow({
  icon,
  title,
  body,
  aside,
  selected,
  onPress,
}: {
  icon: ReactNode;
  title: string;
  body: string;
  aside: string | null;
  selected: boolean;
  onPress: () => void;
}) {
  const colors = useThemeColors();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ selected, checked: selected }}
      accessibilityLabel={`${title}. ${body}${aside ? ` ${aside}.` : ""}`}
      className={
        selected
          ? "gg-card-flush gg-touch flex-row items-start gap-3 border-2 border-brand p-4"
          : "gg-card-flush gg-touch flex-row items-start gap-3 border-2 border-transparent p-4"
      }
      style={({ pressed }) => (pressed ? { opacity: 0.85 } : undefined)}
    >
      {icon}
      <View className="min-w-0 flex-1 gap-1">
        <View className="flex-row flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
          <Text className="max-w-full text-body-lg font-bold text-text-primary">{title}</Text>
          {aside ? <Text className="text-caption text-text-secondary">{aside}</Text> : null}
        </View>
        <Text className="text-body text-text-secondary">{body}</Text>
      </View>
      <View
        className={
          selected
            ? "mt-1 h-6 w-6 items-center justify-center rounded-pill bg-accent"
            : "mt-1 h-6 w-6 rounded-pill border-2 border-outline"
        }
        aria-hidden
      >
        {selected ? <Check size={14} color={colors.accentOn} strokeWidth={3} /> : null}
      </View>
    </Pressable>
  );
}

function AddressRow({
  title,
  line,
  selected,
  first,
  onPress,
  remove,
}: {
  title: string;
  line: string;
  selected: boolean;
  first: boolean;
  onPress: () => void;
  /** The delete control, for a saved address. */
  remove: ReactNode;
}) {
  const colors = useThemeColors();
  return (
    <View
      className={
        first ? "flex-row items-center pr-2" : "flex-row items-center border-t border-outline-subtle pr-2"
      }
    >
      <Pressable
        onPress={onPress}
        accessibilityRole="radio"
        accessibilityState={{ selected, checked: selected }}
        accessibilityLabel={`Deliver to ${title}${line ? `, ${line}` : ""}`}
        className="gg-touch min-w-0 flex-1 flex-row items-center gap-3 p-4"
        style={({ pressed }) => (pressed ? { opacity: 0.7 } : undefined)}
      >
        <PrintSticker name="pin" size={28} />
        <View className="min-w-0 flex-1">
          <Text className="text-body font-medium text-text-primary">{title}</Text>
          {line ? (
            <Text className="text-caption text-text-secondary">
              {line}
            </Text>
          ) : null}
        </View>
        {selected ? <Check size={18} color={colors.textPrimary} strokeWidth={2.5} aria-hidden /> : null}
      </Pressable>
      {remove}
    </View>
  );
}
