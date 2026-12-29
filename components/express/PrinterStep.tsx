import { useRouter } from "expo-router";
import { ChevronDown, Navigation, SlidersHorizontal, X } from "lucide-react-native";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AccessibilityInfo, BackHandler, Platform, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { SecondaryButton } from "@/components/SecondaryButton";
import { PrimaryButton } from "@/components/PrimaryButton";
import { ExpressBigOrderNotice } from "@/components/BigOrderNotice";
import { PlaceSheet } from "@/components/express/PaySheets";
import { EXPRESS_RIGHTS_SCOPE } from "@/components/express/PayStep";
import {
  AskPriceCard,
  ClosedPriceCard,
  DeliveryMinimumNotice,
  type DeliveryMinimumWays,
  PrinterCard,
  PrinterRow,
  RegularWait,
  UnavailableCard,
} from "@/components/express/PrinterCard";
import { PrinterMap } from "@/components/express/PrinterMap";
import { ShopRatingsPanel } from "@/components/express/ShopRatingsPanel";
import { ClosedShopAction, OpenShopAction, ShopProfilePanel, ShopSheetPreview, shopProfileKind, useShopProfileOnMap } from "@/components/express/ShopProfile";
import { FiltersPanel, FulfilmentPanel, PrinterListPanel, SortPanel } from "@/components/express/PrinterPanels";
import { PrintSticker } from "@/components/PrintSticker";
import { Pressable } from "@/components/Pressable";
import { SkeletonLine } from "@/components/Skeleton";
import { useAppActive } from "@/hooks/useAppActive";
import { useAskShop } from "@/hooks/useAskShop";
import { useExpressDemand } from "@/hooks/useExpressDemand";
import { useKnockAnswers } from "@/hooks/useKnockAnswers";
import { knockOffer } from "@/lib/knock";
import { useOrderRegular } from "@/hooks/useOrderRegular";
import { useRequestPick } from "@/hooks/useRequestPick";
import { useThemeColors } from "@/hooks/useTheme";
import type { ExpressPrinterLocation } from "@/lib/api";
import { placeListLocationNote, requestCurrentLocation } from "@/lib/deviceLocation";
import { holdExpressBack } from "@/lib/expressBack";
import { isHomePrinter } from "@/lib/homePrinter";
import { MY_LOCATION_LABEL } from "@/lib/expressPlace";
import { OUTSIDE_DAVAO, READING_PLACE, pointInDavao } from "@/lib/geocode";
import {
  activeFilterCount,
  activeFilterNames,
  applyFilters,
  askFootLine,
  askMoreLine,
  DELIVERY_MINIMUM_MINOR,
  feeRuleWords,
  filtersHideAllLine,
  forPaper,
  isAskPrice,
  isClosedPrice,
  isClosedUnavailable,
  isExpressUnavailable,
  unavailableWords,
  isPricePending,
  mapDetail,
  mapSort,
  mapTitle,
  minimumPanelLine,
  NO_FILTERS,
  noShopNotice,
  allShopsClosed,
  earliestOpeningLabel,
  orderLine,
  shopPricedWhat,
  orderPages,
  searchingTitle,
  sortChipLabel,
  underDeliveryMinimum,
  deliveringCount,
  deliveryMinimumWords,
} from "@/lib/printerMap";
import { usesShopPrices } from "@/lib/whoPrints";
import { originalSizeLabel } from "@/lib/scanCopy";
import {
  claimMapSend,
  currentPrinters,
  expressFlow,
  previewsSettled,
  printerRequestKey,
  printersAnswered,
  printerSearch,
  releaseMapSend,
  retryPrinters,
  useExpress,
} from "@/store/express";
import { PINNED_SPOT_LABEL, useExpressSpot, type ExpressSpot } from "@/store/expressSpot";
import { usePlatformSettings } from "@/store/platformSettings";
import { DELIVERY_HOURS_UNKNOWN, deliveryPause } from "@/lib/gridgoHours";

/** One chip in the row under the header: ink when on, outlined when off. Never yellow. */
export function Chip({
  label,
  on,
  onPress,
  role = "button",
  caret,
  children,
  accessibilityLabel,
}: {
  label?: string;
  on: boolean;
  onPress: () => void;
  role?: "button" | "checkbox";
  caret?: boolean;
  children?: ReactNode;
  accessibilityLabel?: string;
}) {
  const colors = useThemeColors();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole={role}
      accessibilityState={role === "checkbox" ? { checked: on } : undefined}
      accessibilityLabel={accessibilityLabel ?? label}
      className="gg-touch justify-center"
    >
      <View
        className={
          on
            ? "h-11 flex-row items-center gap-1.5 rounded-pill border border-accent bg-accent px-4"
            : "h-11 flex-row items-center gap-1.5 rounded-pill border border-outline bg-surface px-4"
        }
      >
        {children}
        {label ? <Text className={on ? "text-body-lg font-medium text-accent-on" : "text-body-lg font-medium text-text-primary"}>{label}</Text> : null}
        {caret ? <ChevronDown size={16} color={on ? colors.accentOn : colors.textPrimary} strokeWidth={2.25} aria-hidden /> : null}
      </View>
    </Pressable>
  );
}

/** Rows under the count: enough to choose from, with the map still in view on a phone. */
const LISTED_PRINTERS = 2;

function FootPanel({ children, onLayout, height }: { children: ReactNode; onLayout: (height: number) => void; height: number }) {
  const insets = useSafeAreaInsets();
  return (
    <View
      onLayout={(event) => onLayout(event.nativeEvent.layout.height)}
      className="overflow-hidden rounded-t-card border-t border-outline bg-surface"
      style={{ maxHeight: height ? Math.max(144, height - 88) : undefined }}
    >
      <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 16, paddingBottom: Math.max(insets.bottom, 16) }}>
        {children}
      </ScrollView>
    </View>
  );
}

/**
 * "Use this spot?" (gridgo-client#499): the spot a long press dropped, named
 * by its street, before the map looks from there. Delivery goes to a saved
 * place, so there the spot is saved first.
 */
function SpotPanel({
  spot,
  delivering,
  onUse,
  onCancel,
}: {
  spot: ExpressSpot;
  delivering: boolean;
  onUse: () => void;
  onCancel: () => void;
}) {
  const outside = spot.status === "outside";
  const line =
    spot.status === "reading"
      ? READING_PLACE
      : outside
        ? OUTSIDE_DAVAO
        : (spot.address ?? "No street name here. GRIDGO looks from the pin.");
  return (
    <View className="gap-3" accessibilityLiveRegion="polite">
      <View className="gap-1">
        <Text className="text-center text-h3 text-text-primary" accessibilityRole="header">
          Use this spot?
        </Text>
        <Text className={outside ? "text-center text-body text-error" : "text-center text-body text-text-secondary"} numberOfLines={3}>
          {line}
        </Text>
        {delivering && !outside ? (
          <Text className="text-center text-caption text-text-muted">Deliveries go to a saved place. You name this one next.</Text>
        ) : null}
      </View>
      <PrimaryButton label={delivering ? "Save this spot" : "Use this spot"} disabled={outside} onPress={onUse} />
      <SecondaryButton label="Cancel" onPress={onCancel} />
    </View>
  );
}

/**
 * The map's headline and its small print. While the read for this place is
 * out it says what it is looking for, with the small print's lines sweeping
 * where they will land, so the sheet keeps its height when the count arrives
 * (gridgo-client#546). One component either way, so the answer replaces the
 * search in place.
 */
function CountFoot({
  title,
  lines,
  searching = false,
  start = false,
  paused = false,
}: {
  title: string;
  lines: string[];
  searching?: boolean;
  start?: boolean;
  /** The screen is covered or the app is in the background: the sweep rests. */
  paused?: boolean;
}) {
  const align = start ? "" : "text-center ";
  return (
    <View className="gap-1.5 pb-1">
      <Text className={`${align}text-h3 text-text-primary`} accessibilityRole={searching ? "progressbar" : undefined}>
        {title}
      </Text>
      {searching ? (
        <View className={start ? "gap-1 py-0.5" : "items-center gap-1 py-0.5"} aria-hidden>
          <SkeletonLine width="w-full" paused={paused} />
          <SkeletonLine width="w-2/3" paused={paused} />
          {/* The answer is three lines: a third bar keeps the sheet from growing when it lands (UX review of #547). */}
          <SkeletonLine width="w-1/2" paused={paused} />
        </View>
      ) : (
        lines.map((line) => (
          <Text key={line} className={`${align}text-body text-text-secondary`}>
            {line}
          </Text>
        ))
      )}
    </View>
  );
}

// One wait across page preparation and the priced read. A slow answer can
// still land until the client asks again or changes the print or place.
function useSlowPrice(waitingFor: string | null) {
  const [slowFor, setSlowFor] = useState<string | null>(null);
  if (slowFor && slowFor !== waitingFor) setSlowFor(null);
  useEffect(() => {
    if (!waitingFor || slowFor) return;
    const timer = setTimeout(() => setSlowFor(waitingFor), 10_000);
    return () => clearTimeout(timer);
  }, [waitingFor, slowFor]);
  return { slow: slowFor != null && slowFor === waitingFor, restart: () => setSlowFor(null) };
}

/** Over an open card: why its price has not come, and Try again (gridgo-api#543). */
function PriceTrouble({ line, onRetry, inset = false }: { line: string; onRetry: () => void; inset?: boolean }) {
  return (
    <View
      className={inset ? "mx-4 mb-2 flex-row items-center gap-2 rounded-field bg-surface px-3 py-1" : "flex-row items-center gap-2 rounded-field bg-surface px-3 py-1"}
      accessibilityRole="alert"
    >
      <Text className="min-w-0 flex-1 text-body text-text-secondary">{line}</Text>
      <Pressable onPress={onRetry} accessibilityRole="button" className="min-h-11 justify-center px-2">
        <Text className="text-body font-bold text-text-primary underline">Try again</Text>
      </Pressable>
    </View>
  );
}

/**
 * "Who prints it?" (gridgo-client#478, report 1A336F51): one full-screen map
 * under the Express header. Chips choose Pick up or Deliver, the sort and the
 * quick filters; each pin is the client's total for this order; a tap opens
 * that printer's card, whose Send order takes the order on to Pay. Nothing
 * scrolls the page: every choice is a panel over the map.
 */
/**
 * Locate attempts on the map. Each tap remembers the epoch it was made in; a
 * Pick up/Deliver or step change, or the route losing focus, moves it on, so a
 * reply for the old attempt is dropped even if the client is back by then.
 */
let locateEpoch = 0;

/** Cancel the map's locate attempt now: called on a mode change and on navigation blur. */
export function cancelPrinterLocate(): void {
  locateEpoch++;
}

export function PrinterStep({ locations, focused = true, scannedShop }: { scannedShop?: string; locations?: ExpressPrinterLocation[]; focused?: boolean }) {
  const colors = useThemeColors();
  const router = useRouter();
  const spot = useExpressSpot((state) => state.spot);
  const fulfilment = useExpress((state) => state.fulfilment);
  const place = useExpress((state) => state.place);
  const locating = useExpress((state) => state.locating);
  const placeNote = useExpress((state) => state.placeNote);
  const prints = useExpress((state) => state.prints);
  const paperOriginal = useExpress((state) => state.paperOriginal);
  const perPage = useExpress((state) => state.printVersion === 2);
  // A read for the previous print is not this print's list: absent until the new one lands.
  const readShops = useExpress((state) => state.shops);
  const readPrinters = useExpress((state) => state.printers);
  const printersFor = useExpress((state) => state.printersFor);
  const { shops, printers } = currentPrinters({ shops: readShops, printers: readPrinters, printersFor, prints, paperOriginal });
  // A list read for another place, Pick up or Deliver, or sort is not this
  // map's answer: the sheet keeps looking until this one lands (gridgo-client#546).
  const answered = useExpress(printersAnswered);
  // Where the search for the map as it is asked now stands: looking, being
  // read again, answered, or failed with its reason.
  const status = useExpress((state) => printerSearch(state).status);
  const searchError = useExpress((state) => printerSearch(state).error);
  const requestKey = useExpress(printerRequestKey);
  // Loops rest while a screen covers this one or the app is in the background.
  const appActive = useAppActive();
  const live = focused && appActive;
  // GRIDGO is still preparing the pages: the printers are on their way, never "0 printers".
  const preparing = useExpress((state) => !previewsSettled(state, state.prints));
  const previewError = useExpress((state) => state.previewError);
  // The shops that offer the print, listed before their prices (gridgo-api#543).
  const pricing = printers?.pricesPending === true;
  // The pages never settled, or their prices could not be read: said with
  // Try again wherever the client is looking, an open card included.
  const priceError = preparing && previewError ? previewError : pricing && status === "failed" ? searchError : null;
  const waiting = answered ? pricing && printers.shops.some(isPricePending) : preparing;
  const priceWait = useSlowPrice(waiting && !priceError ? requestKey : null);
  const priceTrouble = priceError ?? (priceWait.slow ? "Finding the price is taking longer than usual." : null);
  const retryPrices = () => {
    priceWait.restart();
    if (preparing) void useExpress.getState().preparePreview();
    // A first list can stall alongside the pages. Keep an answered list until the pages settle.
    if (!preparing || !answered) void retryPrinters();
  };
  const sort = mapSort(useExpress((state) => state.printerSort));
  const filters = useExpress((state) => state.printerFilters);
  const settings = usePlatformSettings((state) => state.settings);
  // Picking the next shop for a waiting request: the order's own choices are fixed.
  const rerouting = useExpress((state) => state.rerouteFor != null);
  const excluded = useExpress((state) => state.rerouteFor?.excluded);
  const pick = useRequestPick();
  const asker = useAskShop();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  // The selected shop's ratings, opened from the stars on its card.
  const [ratingsOpen, setRatingsOpen] = useState(false);
  const [mapHeight, setMapHeight] = useState(0);
  const [panel, setPanel] = useState<"sort" | "filters" | "fulfilment" | "place" | "list" | null>(null);
  const [footHeight, setFootHeight] = useState(140);
  const [recenterKey, setRecenterKey] = useState(0);
  // The locate arrow's own answer when the phone will not say where it is.
  const [locateNote, setLocateNote] = useState<string | null>(null);
  const [locatingMe, setLocatingMe] = useState(false);
  const locateTap = useRef(0);

  const shopPrices = !paperOriginal && usesShopPrices(prints);
  const delivering = fulfilment === "delivery";
  // Keep a remote GPS fix for the quote, but don't zoom the map out to another continent.
  const outsidePickup = !rerouting && !delivering && !!place?.measured && !pointInDavao(place);
  // Riders deliver only in GRIDGO's hours: on Deliver outside them, delivery
  // is not running, and when it opens if the schedule says (finding C12).
  // Without GRIDGO's hours (the settings read failed or has not arrived), whether
  // delivery runs is unknown: greyed `closed_now` shops read Unavailable now.
  const schedule = settings?.operatingHours?.schedule;
  const pauseNow = !delivering ? null : schedule ? deliveryPause(schedule) : DELIVERY_HOURS_UNKNOWN;
  const paused = pauseNow != null;
  const pauseOpens = pauseNow?.opens ?? null;
  const pauseKnown = pauseNow?.known ?? true;
  const pause = useMemo(() => (paused ? { opens: pauseOpens, known: pauseKnown } : null), [paused, pauseOpens, pauseKnown]);
  const needsSavedPlace = delivering && place != null && !place.addressId;
  // After a price discussion GRIDGO lists the request's own choices: no place to ask for again.
  const scoped = useExpress((state) => state.rerouteFor?.scoped === true);
  const ready = scoped || (place != null && !needsSavedPlace);
  // Shops already asked on this request stay off the map (a price discussion's shop, 14BC3220).
  // The latest read for these inputs failed: with no list of theirs to keep, the map is empty.
  const failedNow = ready && status === "failed";
  // Kept means any printer this place listed: priced, Ask price or greyed.
  const failed = failedNow && !(answered && (shops?.length || printers?.shops.length));
  // Nothing for these inputs yet: the last place's printers wait, dimmed.
  const searching = ready && !answered && !failed;
  // The same place read again: the list stays, its count waits for the answer.
  const refreshing = ready && status === "refreshing";
  // Counts, prices and the Send on a card follow only an answered search:
  // never a list being read again, nor one whose latest read failed.
  const settled = ready && status === "answered";
  const all = useMemo(
    () => (ready ? forPaper(shops ?? [], shopPrices).filter((card) => !excluded?.includes(card.supplierId)) : []),
    [ready, shops, shopPrices, excluded],
  );
  const visible = useMemo(() => applyFilters(all, filters), [all, filters]);
  // Approved shops that cannot take this job, greyed after the rest so the
  // map is never empty while shops exist (gridgo-client#498). Filters narrow
  // the printers that can take it; these only ever explain the map. A
  // waiting request's next shop is picked from real choices only.
  const greyed = useMemo(
    () => (ready && !rerouting ? forPaper(printers?.shops ?? [], shopPrices).filter(isExpressUnavailable) : []),
    [ready, rerouting, printers?.shops, shopPrices],
  );
  // Closed-for-hours shops with a greyed Express price (gridgo-api#597):
  // filtered by Verified / Open now like open shops, and counted in Filters'
  // "Show N printers" only while Open now is off. Never enter sorting or Pay.
  const closedPriced = useMemo(() => greyed.filter(isClosedPrice), [greyed]);
  const visibleClosedPriced = useMemo(() => applyFilters(closedPriced, filters), [closedPriced, filters]);
  const visibleUnpricedGreyed = useMemo(
    () =>
      greyed.filter((card) => {
        if (isClosedPrice(card)) return false;
        // "Open now" hides all closed shops (gridgo-api#597).
        if (filters.openNow && isClosedUnavailable(card)) return false;
        return true;
      }),
    [greyed, filters.openNow],
  );
  // Shops with no live rate that GRIDGO lets the client ask (gridgo-api#530).
  // Only GRIDGO sends them, so with Ask price off there are none to draw. They
  // are offered on a fresh request and on a price discussion's own map, the
  // only reroute GRIDGO lets pick one. The map's filters narrow them like any
  // printer; a price range hides them, having no price to judge.
  const askOffered = ready && (!rerouting || scoped);
  const askable = useMemo(
    () =>
      askOffered
        ? forPaper(printers?.shops ?? [], shopPrices).filter((card) => isAskPrice(card) && !excluded?.includes(card.supplierId))
        : [],
    [askOffered, printers?.shops, shopPrices, excluded],
  );
  const asking = useMemo(() => applyFilters(askable, filters), [askable, filters]);
  const openFilterable = useMemo(() => [...all, ...askable], [all, askable]);
  const filterable = useMemo(() => [...openFilterable, ...closedPriced], [openFilterable, closedPriced]);
  const mapCards = useMemo(
    () => (ready && !failed ? [...visible, ...asking, ...visibleClosedPriced, ...visibleUnpricedGreyed] : []),
    [ready, failed, visible, asking, visibleClosedPriced, visibleUnpricedGreyed],
  );
  const minimumMinor = printers?.expressDeliveryMinimumMinor ?? DELIVERY_MINIMUM_MINOR;
  const underMinimum = answered && !shopPrices && !rerouting && underDeliveryMinimum(visible, fulfilment);
  const pages = orderPages(all) ?? orderPages(closedPriced);
  // A card belongs to the answer it was opened from: none while a search
  // for other inputs is out or has failed (review of #547).
  const selected = selectedId && answered && !failed
    ? (visible.find((card) => card.supplierId === selectedId) ??
      asking.find((card) => card.supplierId === selectedId) ??
      visibleClosedPriced.find((card) => card.supplierId === selectedId) ??
      visibleUnpricedGreyed.find((card) => card.supplierId === selectedId) ??
      null)
    : null;
  // A price warning belongs only to a pending card. A failed map refresh affects every card.
  const cardPriceTrouble = selected && isPricePending(selected) ? priceTrouble : null;
  const cardTrouble = cardPriceTrouble ?? (failedNow ? searchError : null);
  const retryCard = cardPriceTrouble ? retryPrices : () => void retryPrinters();
  // The shop profile (gridgo-client#560): nothing at all while its switch is off.
  const { entry: profileEntry, tab: profileTab, open: openProfile, retry: retryProfile } = useShopProfileOnMap(
    selected?.supplierId ?? null,
    shopProfileKind(selected),
  );
  // Knock (gridgo-api#583): the open card's own knock, read on its answer notices and on focus.
  const selectedKnock = selected ? knockOffer(selected) : null;
  const cardKnockId = selectedKnock?.id && selectedKnock.status === "waiting" ? selectedKnock.id : null;
  // Clients waiting (C2): one look per visit, fire and forget.
  useExpressDemand();
  useKnockAnswers({ focused: live, cardSupplierId: cardKnockId ? (selected?.supplierId ?? null) : null, cardKnockId });
  const filterCount = activeFilterCount(filters);
  const directory = !printers && !rerouting && !filterCount ? locations : undefined;
  const setFilters = useExpress.getState().setPrinterFilters;
  // A new place, Pick up or Deliver, sort or print closes the open card: it was the old answer's.
  const [cardFor, setCardFor] = useState(requestKey);
  const [shownScan, setShownScan] = useState(false);
  if (cardFor !== requestKey) {
    setCardFor(requestKey);
    setSelectedId(null);
    setRatingsOpen(false);
    setLocateNote(null);
  } else if (scannedShop && !shownScan && settled && live) {
    // A sign is only a preference. Open a live card once, leaving the
    // quote and confirmation to the same controls as a tap on the map.
    setShownScan(true);
    if (!selectedId) {
      if (mapCards.some(card => card.supplierId === scannedShop)) setSelectedId(scannedShop);
      else setLocateNote("The scanned shop isn’t available for this order. Check the other shops.");
    }
  }
  // Picking up measures shops from the client, so the arrow asks the phone
  // where that is (on this tap only). It used to re-frame the saved place,
  // which with location off looked like a button that did nothing (dev
  // end-to-end run, 6 Dec). Delivering, it goes back to the drop-off.
  const asksForLocation = !delivering && !rerouting;
  const locate = async () => {
    setLocateNote(null);
    if (!asksForLocation) {
      setRecenterKey((key) => key + 1);
      return;
    }
    const mine = ++locateTap.current;
    const attempt = locateEpoch;
    const flow = expressFlow();
    const choice = useExpress.getState().placeChoice;
    setLocatingMe(true);
    const result = await requestCurrentLocation();
    if (mine !== locateTap.current) return;
    setLocatingMe(false);
    // Cancelled by a mode, step or focus change, or left Express, or chose
    // another place while the phone answered: the answer is for nothing on
    // screen. The store is checked as it is now too, before any render.
    const now = useExpress.getState();
    if (attempt !== locateEpoch || expressFlow() !== flow || now.placeChoice !== choice || now.step !== "printer" || now.fulfilment !== "pickup") return;
    if (result.status !== "ok") {
      setLocateNote(placeListLocationNote(result));
      return;
    }
    useExpress.getState().setPlace({ lat: result.point.lat, lng: result.point.lng, label: MY_LOCATION_LABEL, addressId: null, measured: true });
    setRecenterKey((key) => key + 1);
  };
  useEffect(
    () => () => {
      locateTap.current++;
    },
    [],
  );
  // The mode or step changing cancels a locate attempt in the same call that
  // changes it, not in a later effect (review B2).
  useEffect(
    () =>
      useExpress.subscribe((state, previous) => {
        if (state.fulfilment !== previous.fulfilment || state.step !== previous.step) cancelPrinterLocate();
      }),
    [],
  );
  // Losing focus cancels it too: the route also cancels on navigation blur.
  useEffect(() => {
    if (!focused) cancelPrinterLocate();
  }, [focused]);
  // Android Back closes the note first, like its Close control; only then
  // does Back step out of the map (review B5). Only while the map is focused:
  // with Alerts on top, Back is Alerts'.
  useEffect(() => {
    if (!locateNote || !focused) return;
    const back = BackHandler.addEventListener("hardwareBackPress", () => {
      setLocateNote(null);
      return true;
    });
    return () => back.remove();
  }, [locateNote, focused]);
  // The shop profile covers the map like a screen of its own: Back closes it
  // back to the map, like its ✕, rather than leaving the Express step. Android
  // Back arrives here; browser Back and the iOS swipe through the route (N6).
  const profileOpen = selected != null && profileTab != null;
  useEffect(() => {
    if (!profileOpen || !focused) return;
    const close = () => setSelectedId(null);
    const back = BackHandler.addEventListener("hardwareBackPress", () => {
      close();
      return true;
    });
    const release = holdExpressBack(close);
    return () => {
      back.remove();
      release();
    };
  }, [profileOpen, focused]);

  // A pressed spot belongs to this map; leaving the step lets it go.
  useEffect(() => () => useExpressSpot.getState().clear(), []);
  // A panel's own close only closes that panel: one panel handing over to
  // another (Change → the place list) must not be shut by the first one's
  // slide-out finishing (gridgo-client#499).
  const closePanel = (own: NonNullable<typeof panel>) => () => setPanel((open) => (open === own ? null : open));

  // A long press drops a pin; the map looks from there once the client says so.
  const pressSpot = useCallback((point: { lat: number; lng: number }) => {
    setSelectedId(null);
    setRatingsOpen(false);
    setPanel(null);
    void useExpressSpot.getState().press(point);
  }, [setPanel]);
  const clearAskError = asker.clearError;
  const selectPrinter = useCallback(
    (id: string) => {
      // The last place's pins are dimmed while this place is read: not a choice.
      if (searching) return;
      useExpressSpot.getState().clear();
      setSelectedId(id);
      setRatingsOpen(false);
      clearAskError();
    },
    [searching, clearAskError],
  );
  const showPrinters = () => {
    if (mapCards.length === 1) selectPrinter(mapCards[0].supplierId);
    else setPanel("list");
  };
  const listLabel = mapCards.length === 1 ? "See shop details" : "View printer list";
  const confirmSpot = () => {
    if (!spot || spot.status === "outside") return;
    useExpressSpot.getState().clear();
    if (delivering) {
      // A rider needs a saved place: name it, and it comes back here chosen.
      router.push({ pathname: "/saved-place", params: { lat: String(spot.point.lat), lng: String(spot.point.lng), for: "express" } });
      return;
    }
    useExpress.getState().setPlace({ lat: spot.point.lat, lng: spot.point.lng, label: spot.label ?? PINNED_SPOT_LABEL, addressId: null });
    // Frame the new place even if the client had panned the map.
    setRecenterKey((key) => key + 1);
  };

  // Out of Express into the regular flow for the same product, files carried along.
  const regular = useOrderRegular();
  const orderRegular = regular.start;
  const regularWait = { blocked: regular.blocked, openOrders: regular.openOrders };

  // At the tap: the card must still be this search's answer.
  const cardCurrent = () => printersAnswered(useExpress.getState()) && printerSearch(useExpress.getState()).status === "answered";
  const send = () => {
    // A pending card has no price to send yet; its Send waits for the preview.
    if (!selected || isPricePending(selected) || !cardCurrent()) return;
    if (rerouting) {
      // The map's one send: none while an Ask is out, and no Ask while this one is.
      const flow = claimMapSend(selected.supplierId);
      if (flow == null) return;
      void pick.send(selected).finally(() => releaseMapSend(flow));
      return;
    }
    if (useExpress.getState().asking || useExpress.getState().leaving) return;
    useExpress.getState().chooseShop(selected.supplierId, selected);
    useExpress.getState().goTo("pay");
  };

  const chooseFulfilment = (next: typeof fulfilment) => {
    useExpress.getState().setFulfilment(next);
    setSelectedId(null);
    // Delivery goes to a saved place; without one, the place panel follows.
    setPanel(next === "delivery" && !place?.addressId ? "place" : null);
  };

  // The map's ways on from under the Deliver minimum: the foot's and a card's (gridgo-client#574).
  const minimumWays: DeliveryMinimumWays = {
    minimumMinor,
    onPickup: () => chooseFulfilment("pickup"),
    onAddPages: () => {
      // Pages and copies are on Preview's settings; a longer document
      // would otherwise open on its colour-by-page view.
      useExpress.getState().goTo("preview");
      useExpress.getState().setPreviewView("settings");
    },
  };

  const emptyNotice = paperOriginal
    ? {
        title: "No Scan and copy shop fits this size",
        body: `No nearby shop has Scan and copy turned on for ${originalSizeLabel(paperOriginal.size)} right now.`,
      }
    : noShopNotice({ greyed, pause, canSwitch: delivering && !rerouting });
  const totalAvailable = openFilterable.length;
  const panelNoShopSummary =
    settled && totalAvailable === 0
      ? emptyNotice.title === "Nearby shops are closed"
        ? `${emptyNotice.title}. ${emptyNotice.body}`
        : emptyNotice.body
      : null;
  // The filter sheet already offers the regular order action. Keep the API's
  // opening time and special cases without repeating the map instructions.
  const filterSummary = () => {
    if (!panelNoShopSummary || paperOriginal || pause || !greyed.length) return panelNoShopSummary;
    if (allShopsClosed(greyed)) {
      const opening = earliestOpeningLabel(greyed);
      return opening ? `First shop opens ${opening}.` : "Nearby shops are closed.";
    }
    return "Express unavailable nearby. Check the map for details.";
  };
  const panelOrderRegular = !rerouting && greyed.length > 0 && !regular.blocked ? orderRegular : undefined;

  let foot: ReactNode;
  // The headline a screen reader is told when it changes: the search, then its answer.
  let said: string | null = null;
  if (spot && !rerouting) {
    foot = <SpotPanel spot={spot} delivering={delivering} onUse={confirmSpot} onCancel={() => useExpressSpot.getState().clear()} />;
  } else if (selected) {
    foot = null;
  } else if (!ready) {
    foot = (
      <View className="gap-3">
        <Text className="text-center text-h3 text-text-primary">{delivering ? "Where should it go?" : "Where are you?"}</Text>
        <Text className="text-center text-body text-text-secondary">
          {delivering
            ? "Choose a saved place to see printers and totals."
            : locating
              ? "Finding where you are…"
              : "Set where you are to see printers near you."}
        </Text>
        {placeNote && !delivering ? <Text className="text-center text-caption text-text-muted">{placeNote}</Text> : null}
        <PrimaryButton label="Choose a place" onPress={() => setPanel("place")} />
      </View>
    );
  } else if (failed) {
    said = `Printers not loaded. ${searchError ?? ""}`.trim();
    foot = (
      <View className="gap-3">
        <Text className="text-center text-h3 text-text-primary">Printers not loaded</Text>
        <Text className="text-center text-body text-text-secondary">{searchError}</Text>
        <SecondaryButton label="Try again" onPress={() => void retryPrinters()} />
      </View>
    );
  } else if (priceTrouble) {
    // The pages never settled, or their prices could not be read: the shops
    // stay on the map and Try again asks for the same thing again.
    said = `${visible.length ? "Prices not ready yet" : "Printers not loaded"}. ${priceTrouble}`;
    foot = (
      <View className="gap-3">
        <Text className="text-center text-h3 text-text-primary">{visible.length ? "Prices not ready yet" : "Printers not loaded"}</Text>
        <Text className="text-center text-body text-text-secondary">{priceTrouble}</Text>
        <SecondaryButton label="Try again" onPress={retryPrices} />
      </View>
    );
  } else if (failedNow) {
    // Read again and failed: the list stays on the map, said as not updated, with Try again.
    said = `Printers not updated. ${searchError ?? ""}`.trim();
    foot = (
      <View className="gap-3">
        <Text className="text-center text-h3 text-text-primary">Printers not updated</Text>
        <Text className="text-center text-body text-text-secondary">{searchError}</Text>
        <SecondaryButton label="Try again" onPress={() => void retryPrinters()} />
      </View>
    );
  } else if (!answered || refreshing) {
    said = directory?.length && !answered
      ? "Checking printers for your files…"
      : searchingTitle(fulfilment, shopPrices, shopPricedWhat(prints), answered);
    foot = <CountFoot title={said} lines={[]} searching start={delivering && !shopPrices} paused={!live} />;
  } else if (underMinimum) {
    said = deliveryMinimumWords(minimumMinor);
    foot = <DeliveryMinimumNotice {...minimumWays} line={minimumPanelLine(visible, pages, minimumMinor)} />;
  } else if (printers && !visible.length && asking.length) {
    // Only shops with no price yet can take it: they are asked, never priced here.
    said = "Ask a shop for its price";
    foot = (
      <View className="gap-1 pb-1">
        <Text className="text-center text-h3 text-text-primary">Ask a shop for its price</Text>
        <Text className="text-center text-body text-text-secondary">{askFootLine(asking.length)}</Text>
        <SecondaryButton label={listLabel} onPress={showPrinters} />
      </View>
    );
  } else if (
    printers &&
    !visible.length &&
    (all.length || askable.length || (closedPriced.length > 0 && visibleClosedPriced.length === 0))
  ) {
    // Filters only ever narrow: say which ones emptied the map, and undo them in one tap.
    const names = activeFilterNames(filters);
    said = "No printer matches your filters";
    foot = (
      <View className="gap-3">
        <View className="gap-1">
          <Text className="text-center text-h3 text-text-primary">No printer matches your filters</Text>
          <Text className="text-center text-body text-text-secondary">{filtersHideAllLine(filters)}</Text>
        </View>
        <SecondaryButton
          label={names.length === 1 ? `Turn off ${names[0]}` : "Clear all filters"}
          onPress={() => setFilters(NO_FILTERS)}
        />
      </View>
    );
  } else if (printers && !visible.length && greyed.length) {
    said = emptyNotice.title;
    foot = (
      <View className="gap-3">
        <View className="gap-1">
          <Text className="text-center text-h3 text-text-primary">{emptyNotice.title}</Text>
          <Text className="text-center text-body text-text-secondary">
            {!pause && !paperOriginal && greyed.length === 1 && !allShopsClosed(greyed)
              ? unavailableWords(greyed[0])
              : emptyNotice.body}
          </Text>
        </View>
        <View className="flex-row gap-2">
          {mapCards.length ? <SecondaryButton className="flex-1" label={listLabel} onPress={showPrinters} /> : null}
          <SecondaryButton className="flex-1" label="Try again" onPress={() => void retryPrinters()} />
        </View>
        {/* Pick up is not promised: switching shows which shops can take it now. A placed delivery keeps its mode. */}
        {pause && delivering && !rerouting ? (
          <SecondaryButton label="Switch to Pick up" onPress={() => chooseFulfilment("pickup")} />
        ) : null}
        {regular.blocked ? (
          <RegularWait {...regularWait} center />
        ) : (
          <PrimaryButton label="Order the regular way" onPress={orderRegular} />
        )}
      </View>
    );
  } else if (printers && !visible.length) {
    said = emptyNotice.title;
    // Only a fresh request can still change how it is got: a delivery already
    // placed (the reroute map) keeps its mode, like the mode chip (review of #555).
    const offerPickup = delivering && !rerouting;
    foot = (
      <View className="gap-3">
        <Text className="text-center text-h3 text-text-primary">{emptyNotice.title}</Text>
        <Text className="text-center text-body text-text-secondary">{emptyNotice.body}</Text>
        {/* A real zero is not a dead end (UX review of #547). */}
        {offerPickup ? (
          <SecondaryButton label="Switch to Pick up" onPress={() => chooseFulfilment("pickup")} />
        ) : null}
        <Pressable onPress={() => void retryPrinters()} accessibilityRole="button" className={offerPickup ? "gg-touch items-center justify-center" : "gg-btn-secondary"}>
          <Text className={offerPickup ? "text-body-lg font-medium text-text-secondary underline" : "text-button text-text-primary"}>Try again</Text>
        </Pressable>
      </View>
    );
  } else {
    const detail = mapDetail({
      hasHome: mapCards.some(isHomePrinter),
      order: orderLine(prints, pages, shopPrices, perPage),
      what: shopPricedWhat(prints),
      fulfilment,
      placeLabel: place?.label ?? null,
      shopPrices,
      // Express names GRIDGO's fee rule whatever the client fee switch says (7AF18935).
      feeWords: feeRuleWords(all),
      // Accept-first: a home pickup point unlocks once the printer accepts.
      revealedOn: "accept",
    });
    // A shop under the Deliver minimum is on the map but does not deliver
    // (gridgo-client#574). A shop-priced title counts the shops that print it.
    said = mapTitle(shopPrices ? visible.length : deliveringCount(visible, fulfilment), fulfilment, shopPrices, shopPricedWhat(prints), pricing);
    // The printers themselves, not only their count: a row opens the card a pin opens.
    const listed = visible.slice(0, LISTED_PRINTERS);
    foot = (
      <View className="gap-3">
        <CountFoot title={said} lines={[detail, asking.length ? askMoreLine(asking.length) : null].filter((line): line is string => line != null)} start={delivering && !shopPrices} />
        <View className="gap-2">
          {listed.map((card) => (
            <PrinterRow
              key={card.supplierId}
              card={card}
              fulfilment={fulfilment}
              shopPrices={shopPrices}
              deliveryMinimumMinor={minimumMinor}
              onPress={() => {
                useExpressSpot.getState().clear();
                setSelectedId(card.supplierId);
                setRatingsOpen(false);
                asker.clearError();
              }}
            />
          ))}
          {mapCards.length > listed.length ? <SecondaryButton label={listLabel} onPress={showPrinters} /> : null}
        </View>
      </View>
    );
  }
  if (spot) said = null;
  else if (selected) said = cardPriceTrouble ?? (failedNow && searchError ? `Printers not updated. ${searchError}` : null);
  // Said once each: arriving on a map already answered says nothing new.
  // What is said changes once per state of the search; arriving on a map
  // already answered says nothing new. On the web, where announcing is a
  // no-op, a polite live region says it instead.
  const [lastSaid, setLastSaid] = useState<string | null | undefined>(undefined);
  const [liveText, setLiveText] = useState("");
  if (said !== lastSaid) {
    setLastSaid(said);
    if (said && (lastSaid !== undefined || searching)) setLiveText(said);
  }
  useEffect(() => {
    if (liveText && Platform.OS !== "web") AccessibilityInfo.announceForAccessibility(liveText);
  }, [liveText]);
  // An Ask refused for a shop that has left the map: its card went with its
  // pin, so the reason is said here, over whatever the map says now.
  if (asker.error && !(selected && isAskPrice(selected))) {
    foot = (
      <View className="gap-3">
        <Text className="rounded-field bg-surface-variant px-3 py-2 text-body text-error" accessibilityRole="alert">
          {asker.error}
        </Text>
        {foot}
      </View>
    );
  }

  return (
    <View className="flex-1 bg-surface">
      {Platform.OS === "web" ? (
        <Text accessibilityLiveRegion="polite" style={{ position: "absolute", width: 1, height: 1, overflow: "hidden" }}>
          {liveText}
        </Text>
      ) : null}
      {/* The shop profile covers the map these chips filter: they step aside for it, which on a
          small phone is the room the shop's work needs, and come back when it closes. */}
      {profileOpen ? null : (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: 8, paddingHorizontal: 16, paddingBottom: 8 }}
          className="flex-grow-0"
        >
          <Chip on={false} onPress={() => setPanel("filters")} accessibilityLabel={filterCount ? `Filters, ${filterCount} on` : "Filters"}>
            <View>
              <SlidersHorizontal size={20} color={colors.textPrimary} strokeWidth={2.25} aria-hidden />
              {filterCount ? (
                <View className="absolute h-4 min-w-4 items-center justify-center rounded-pill bg-action-yellow px-1" style={{ top: -12, right: -12 }}>
                  <Text className="text-caption font-bold text-action-yellow-on" style={{ fontSize: 10, lineHeight: 14 }}>
                    {filterCount}
                  </Text>
                </View>
              ) : null}
            </View>
          </Chip>
          <Chip
            on
            label={delivering ? "Deliver" : "Pick up"}
            caret={!rerouting}
            accessibilityLabel={rerouting ? (delivering ? "Deliver" : "Pick up") : `${delivering ? "Deliver" : "Pick up"}. Change how you get it`}
            onPress={() => (rerouting ? undefined : setPanel("fulfilment"))}
          />
          <Chip on={false} caret label={sortChipLabel(sort)} accessibilityLabel={`Sort: ${sortChipLabel(sort)}`} onPress={() => setPanel("sort")} />
          <Chip role="checkbox" on={filters.verified} label="Verified" onPress={() => setFilters({ ...filters, verified: !filters.verified })} />
          <Chip role="checkbox" on={filters.openNow} label="Open now" onPress={() => setFilters({ ...filters, openNow: !filters.openNow })} />
        </ScrollView>
      )}

      {!rerouting && settings?.bigOrders?.enabled === true ? <ExpressBigOrderNotice pages={pages} className="mx-4 mb-2" /> : null}
      <View className="flex-1" onLayout={(event) => setMapHeight(event.nativeEvent.layout.height)}>
        <PrinterMap
          place={outsidePickup ? null : place}
          frameSinglePrinter={outsidePickup}
          // A failed search takes the directory's "Checking…" pins away: nothing is checking any more.
          locations={failed ? undefined : directory}
          cards={mapCards}
          searching={searching}
          paused={!live}
          selectedId={selected?.supplierId ?? null}
          minimumMinor={underMinimum ? minimumMinor : null}
          deliveryMinimumMinor={minimumMinor}
          pause={pause}
          padBottom={footHeight}
          recenterKey={recenterKey}
          pending={rerouting ? null : (spot?.point ?? null)}
          // Rerouting keeps the order's own place: no new spot there.
          onLongPress={rerouting ? undefined : pressSpot}
          onPrinter={selectPrinter}
        />
        {outsidePickup && !locateNote && !selected && !spot ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Choose a place in Davao"
            accessibilityHint="Your phone is outside Davao. Choose a local pickup area."
            className="absolute left-4 top-4 min-h-12 max-w-[66%] flex-row items-center gap-2 rounded-pill bg-surface px-3 py-2 shadow-sheet"
            onPress={() => setPanel("place")}
          >
            <PrintSticker name="pin" size={24} />
            <Text className="shrink text-body font-bold text-text-primary">Choose area</Text>
          </Pressable>
        ) : null}
        <Pressable
          onPress={() => void locate()}
          disabled={locatingMe}
          accessibilityRole="button"
          accessibilityLabel={place?.measured ? "Back to where you are" : asksForLocation ? "Find where you are" : "Back to your place"}
          accessibilityState={{ busy: locatingMe }}
          className="absolute right-4 top-4 h-14 w-14 items-center justify-center rounded-pill bg-surface shadow-sheet"
        >
          <Navigation size={22} color={locatingMe ? colors.textMuted : colors.textPrimary} fill={locatingMe ? colors.textMuted : colors.textPrimary} strokeWidth={2} aria-hidden />
        </Pressable>
        {locateNote ? (
          <View className="absolute left-4 right-20 top-4 flex-row items-start gap-2 rounded-card border border-outline bg-surface py-2 pl-3 pr-1 shadow-sheet" accessibilityRole="alert">
            <Text className="min-w-0 flex-1 py-1 text-body text-text-primary">{locateNote}</Text>
            <Pressable onPress={() => setLocateNote(null)} accessibilityRole="button" accessibilityLabel="Close" className="h-11 w-11 items-center justify-center">
              <X size={18} color={colors.textPrimary} strokeWidth={2.25} aria-hidden />
            </Pressable>
          </View>
        ) : null}
        <View className="absolute bottom-0 left-0 right-0">
          {spot && !rerouting ? (
            <FootPanel height={mapHeight} onLayout={setFootHeight}>{foot}</FootPanel>
          ) : selected && profileTab ? (
            <View>
              {cardTrouble ? <PriceTrouble line={cardTrouble} onRetry={retryCard} inset /> : null}
              {rerouting && pick.error ? (
                <Text className="mx-4 mb-2 rounded-field bg-surface px-3 py-2 text-body text-error" accessibilityRole="alert">
                  {pick.error}
                </Text>
              ) : null}
              <ShopProfilePanel
                key={selected.supplierId}
                card={selected}
                entry={profileEntry}
                tab={profileTab}
                onTab={openProfile}
                onRetry={retryProfile}
                onClose={() => setSelectedId(null)}
                onLayout={setFootHeight}
                height={mapHeight || undefined}
                action={
                  isExpressUnavailable(selected) ? (
                    <ClosedShopAction
                      card={selected}
                      pause={pause}
                      printersRead={printers}
                      onRegular={orderRegular}
                      onTryAnother={() => setSelectedId(null)}
                      regularWait={regularWait}
                    />
                  ) : (
                    <OpenShopAction
                      card={selected}
                      fulfilment={fulfilment}
                      sending={pick.busy || asker.busy}
                      held={!settled}
                      onSend={send}
                      minimum={rerouting ? null : minimumWays}
                    />
                  )
                }
              />
            </View>
          ) : selected && isAskPrice(selected) ? (
            <View className="px-4" style={{ paddingBottom: 16 }} onLayout={(event) => setFootHeight(event.nativeEvent.layout.height)}>
              <AskPriceCard
                card={selected}
                fulfilment={fulfilment}
                rightsScope={rerouting ? null : EXPRESS_RIGHTS_SCOPE}
                sending={asker.busy}
                held={!settled}
                error={asker.error}
                onAsk={() => {
                  if (cardCurrent()) void asker.ask(selected);
                }}
                onOpenPolicy={(href) => router.push(href)}
                onClose={() => setSelectedId(null)}
              />
              {/* Same as a priced card: a failed read of this place is said over it, with Try again. */}
              {failedNow && searchError ? <PriceTrouble line={searchError} onRetry={() => void retryPrinters()} inset /> : null}
            </View>
          ) : selected && isClosedPrice(selected) && ratingsOpen ? (
            <View>
              {cardTrouble ? <PriceTrouble line={cardTrouble} onRetry={retryCard} inset /> : null}
              <ShopRatingsPanel
                card={selected}
                fulfilment={fulfilment}
                sending={pick.busy || asker.busy}
                held={!settled}
                onSend={send}
                onClose={() => setRatingsOpen(false)}
                onLayout={setFootHeight}
                maxHeight={mapHeight || undefined}
              />
            </View>
          ) : selected && isClosedPrice(selected) ? (
            <View className="px-4" style={{ paddingBottom: 16 }} onLayout={(event) => setFootHeight(event.nativeEvent.layout.height)}>
              <ClosedPriceCard
                key={selected.supplierId}
                card={selected}
                fulfilment={fulfilment}
                shopPrices={shopPrices}
                onRegular={orderRegular}
                regularWait={regularWait}
                onRatings={() => setRatingsOpen(true)}
                onClose={() => setSelectedId(null)}
                printersRead={printers}
              />
            </View>
          ) : selected && isExpressUnavailable(selected) ? (
            <View className="px-4" style={{ paddingBottom: 16 }} onLayout={(event) => setFootHeight(event.nativeEvent.layout.height)}>
              <UnavailableCard
                card={selected}
                pause={pause}
                onRegular={orderRegular}
                regularWait={regularWait}
                onClose={() => setSelectedId(null)}
                printersRead={printers}
              />
            </View>
          ) : selected && ratingsOpen ? (
            <View>
              {cardTrouble ? <PriceTrouble line={cardTrouble} onRetry={retryCard} inset /> : null}
              {rerouting && pick.error ? (
                <Text className="mx-4 mb-2 rounded-field bg-surface px-3 py-2 text-body text-error" accessibilityRole="alert">
                  {pick.error}
                </Text>
              ) : null}
              <ShopRatingsPanel
                card={selected}
                fulfilment={fulfilment}
                sending={pick.busy || asker.busy}
                held={!settled}
                onSend={send}
                onClose={() => setRatingsOpen(false)}
                onLayout={setFootHeight}
                maxHeight={mapHeight || undefined}
              />
            </View>
          ) : selected ? (
            <View className="gap-2 px-4" style={{ paddingBottom: 16 }} onLayout={(event) => setFootHeight(event.nativeEvent.layout.height)}>
              {cardTrouble ? <PriceTrouble line={cardTrouble} onRetry={retryCard} /> : null}
              {rerouting && pick.error ? (
                <Text className="rounded-field bg-surface px-3 py-2 text-body text-error" accessibilityRole="alert">
                  {pick.error}
                </Text>
              ) : null}
              <PrinterCard
                key={selected.supplierId}
                card={selected}
                fulfilment={fulfilment}
                shopPrices={shopPrices}
                revealedOn="accept"
                sending={pick.busy || asker.busy}
                held={!settled}
                onSend={send}
                onClose={() => setSelectedId(null)}
                onRatings={() => setRatingsOpen(true)}
                // A placed delivery keeps its mode: the minimum only applies to a fresh request.
                minimum={rerouting ? null : minimumWays}
                preview={profileEntry ? <ShopSheetPreview entry={profileEntry} onOpen={openProfile} /> : null}
                onSeeShop={profileEntry ? () => openProfile("services") : undefined}
              />
            </View>
          ) : (
            <FootPanel height={mapHeight} onLayout={setFootHeight}>{foot}</FootPanel>
          )}
        </View>
      </View>

      <PrinterListPanel
        open={panel === "list" && !searching && mapCards.length > 0}
        onClose={closePanel("list")}
        cards={mapCards}
        fulfilment={fulfilment}
        shopPrices={shopPrices}
        minimumMinor={minimumMinor}
        pause={pause}
        onSelect={(id) => {
          setPanel(null);
          selectPrinter(id);
        }}
      />
      <SortPanel
        open={panel === "sort"}
        onClose={closePanel("sort")}
        sort={sort}
        pages={pages}
        count={settled ? visible.length + asking.length : null}
        availableCount={totalAvailable}
        noShopSummary={panelNoShopSummary}
        onOrderRegular={panelOrderRegular}
        onSort={(next) => useExpress.getState().setPrinterSort(next)}
      />
      <FiltersPanel
        open={panel === "filters"}
        onClose={closePanel("filters")}
        cards={filterable}
        filters={filters}
        onApply={setFilters}
        counting={settled}
        noShopSummary={filterSummary()}
        onOrderRegular={panelOrderRegular}
      />
      <FulfilmentPanel
        open={panel === "fulfilment"}
        onClose={closePanel("fulfilment")}
        fulfilment={fulfilment}
        placeLabel={place?.label ?? null}
        onFulfilment={chooseFulfilment}
        onChangePlace={() => setPanel("place")}
      />
      <PlaceSheet open={panel === "place"} onClose={closePanel("place")} />
    </View>
  );
}
