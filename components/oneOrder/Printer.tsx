import { Navigation, SlidersHorizontal } from "lucide-react-native";
import { useEffect, useState } from "react";
import { Pressable, ScrollView, Text, View, useWindowDimensions } from "react-native";
import { Screen } from "@/components/Screen";
import { Sheet } from "@/components/Sheet";
import { PrinterMap } from "@/components/express/PrinterMap";
import { Chip } from "@/components/express/PrinterStep";
import { Action, ErrorLine, Steps } from "@/components/orderFlow/Common";
import { useOneQuote } from "@/hooks/useOneQuote";
import { useThemeColors } from "@/hooks/useTheme";
import { listAddresses, type BigOrderTrigger } from "@/lib/api";
import { distanceLabel } from "@/lib/express";
import { defaultPlaceDeps, resolveDefaultPlace } from "@/lib/expressPlace";
import { adminTrigger, suggestedDate, type Timing } from "@/lib/oneOrder";
import { canRequest, earliest, mapBody, pickReason, queueWords, readyTime, unavailable, type Filters, type MapResult, type Printer } from "@/lib/onePrinter";
import { MAP_SORTS, pinPesos, sortShops, type MapSort } from "@/lib/printerMap";
import { isCompleteRanking } from "@/lib/priorities";
import { dateWords, type Job } from "@/lib/serviceOrder";
import { PrinterPrice } from "./PrinterPrice";
import { Priorities } from "./Priorities";

export type Destination = "pickup" | "delivery";
export type MapProps = {
  scannedShop?: string;
  job: Job; timing: Timing; filters: Filters; update: (filters: Filters) => void;
  destination: Destination; prefer: (value: Destination) => void;
  fallback: (date: string) => void; send: (shop: Printer, changed: () => void) => void; admin: (hit: BigOrderTrigger) => void;
  busy?: boolean; error?: string; clearError: () => void;
};

function details(shop: Printer, mode: Timing["mode"]) {
  return [
    Number.isFinite(shop.distanceMeters) && (shop.distanceApproximate ? "About " : "") + distanceLabel(shop.distanceMeters),
    queueWords(shop, mode),
    shop.rating && "★ " + shop.rating.average.toFixed(1),
    shop.verified && "Verified",
  ].filter(Boolean).join(" · ");
}

export function PrinterStep({ scannedShop, job, timing, filters, update, destination, prefer, fallback, send, admin, busy, error, clearError }: MapProps) {
  const c = useThemeColors();
  const { height, fontScale } = useWindowDimensions();
  const [selected, select] = useState(scannedShop ?? "");
  const [previous, remember] = useState<Printer>();
  const [panel, show] = useState<"priority" | "list" | "method" | null>(null);
  const [sort, order] = useState<MapSort>("nearest");
  const [pad, measure] = useState(260);
  const [room, fit] = useState(0);
  const [center, recenter] = useState(0);
  const quote = useOneQuote<MapResult>("shops", mapBody(job, timing, filters));
  const map = quote.data;
  const hit = adminTrigger(job, quote.admin);
  const shops = map?.shops ?? [];
  const id = selected || map?.pick?.supplierId;
  const shop = shops.find(s => s.supplierId === id) ?? shops.find(s => s.supplierId === map?.pick?.supplierId);
  const modes: Destination[] = [];
  if (shop?.pickup === "office" || shop?.pickup === "shop") modes.push("pickup");
  if (shop?.deliveryAvailable) modes.push("delivery");
  const method = modes.includes(destination) ? destination : modes[0];
  const recommended = !!shop && shop.supplierId === map?.pick?.supplierId;
  const pickDate = () => fallback(map ? suggestedDate(map) : "");
  const oldPrice = previous?.price?.totalMinor;
  const currentPrice = shop?.price?.totalMinor;
  const notice = quote.fresh && previous && (
    !shop || previous.supplierId !== shop.supplierId || !canRequest(shop, timing.mode) ?
      "That shop can’t take this order now. Check the available printers." :
      oldPrice && currentPrice && oldPrice !== currentPrice ?
        "The price changed from " + pinPesos(oldPrice) + " to " + pinPesos(currentPrice) + ". Check it before you send." :
        "The shop’s offer changed. Check the details before you send."
  );
  function submit(printer: Printer) {
    if (!ready) return;
    remember(undefined);
    send(printer, () => {
      remember(printer);
      select(printer.supplierId);
      quote.retry();
    });
  }
  const close = () => show(null);
  const [locating, locate] = useState(!filters.place);
  // Start with the server's default origin. Never send a request while the
  // answer is being replaced with the one for this phone's location.
  useEffect(() => {
    if (!locating) return;
    let active = true;
    void resolveDefaultPlace(true, defaultPlaceDeps(listAddresses), () => active).then(result => {
      if (!active) return;
      if ("place" in result) update({ ...filters, place: result.place });
      locate(false);
    });
    return () => { active = false; };
  }, [filters, locating, update]);
  const ready = quote.fresh && !locating && !busy;
  const cards = shops.map(s => {
    // Pins encode availability for the requested day. Keep the real
    // opening hours on the original card, including queued requests.
    if (canRequest(s, timing.mode)) return { ...s, isOpenNow: true, openStatus: "open" };
    return { ...s, selectable: false, expressAvailable: s.unavailabilityReason !== "express_unavailable" };
  });
  return (
    <Screen edges={["bottom"]}>
      <View className="px-4 py-3"><Steps index={2} unified /></View>
      <ScrollView horizontal className="flex-grow-0" showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 8, paddingHorizontal: 16, paddingBottom: 8 }}>
        <Chip accessibilityLabel="Your priorities" on={false} onPress={() => show("priority")}><SlidersHorizontal size={20} color={c.textPrimary} /></Chip>
        {method && <Chip label={method === "pickup" ? "Pick up" : "Deliver"} on caret onPress={() => show("method")} />}
        <Chip label={MAP_SORTS.find(s => s.value === sort)?.chip} on={false} caret onPress={() => show("list")} />
        <Chip label="Verified" role="checkbox" on={filters.verifiedOnly} onPress={() => {
          select("");
          update({ ...filters, verifiedOnly: !filters.verifiedOnly });
        }} />
      </ScrollView>
      <View className="flex-1" onLayout={e => fit(e.nativeEvent.layout.height)}>
        <PrinterMap frameSinglePrinter cards={cards} place={filters.place} selectedId={shop?.supplierId ?? null}
          minimumMinor={null} padBottom={pad} recenterKey={center} onPrinter={id => { remember(undefined); select(id); }} searching={quote.loading} />
        <Pressable accessibilityRole="button" accessibilityLabel="Centre on my location" className="absolute right-4 top-4 h-14 w-14 items-center justify-center rounded-pill bg-surface"
          onPress={() => { locate(true); recenter(n => n + 1); }}>
          <Navigation size={19} color={c.textPrimary} />
        </Pressable>
        <View className="absolute bottom-0 left-0 right-0 gap-2 rounded-t-card bg-surface px-4 pb-3 pt-2"
          onLayout={e => measure(e.nativeEvent.layout.height)} style={{ maxHeight: Math.max(height * 0.52, room - 16) }}>
          <View className="h-1 w-11 self-center rounded-pill bg-outline" />
          <ErrorLine text={quote.error || error || ""} retry={() => { clearError(); quote.retry(); }} />
          {quote.fresh && !!scannedShop && selected === scannedShop && shop?.supplierId !== scannedShop &&
            <Text accessibilityRole="alert" className="text-body font-bold text-text-primary">The scanned shop isn’t available for this order. Check the other shops.</Text>}
          {!!notice && <Text accessibilityRole="alert" className="text-body font-bold text-text-primary">{notice}</Text>}
          {hit ? <Action title="Review big order" onPress={() => admin(hit)} /> :
            shop ? (
              // On a small screen the details scroll. The action stays in view under them.
              <View className="min-h-0 shrink gap-3 rounded-card border-2 border-action-yellow p-3">
                <ScrollView className="shrink grow-0" contentContainerStyle={{ gap: 12 }}>
                  <View className="flex-row flex-wrap items-center justify-between">
                    {recommended && <Text className="rounded-pill bg-action-yellow px-3 py-1 text-caption font-bold text-action-yellow-on">GRIDGO&apos;S PICK FOR YOU</Text>}
                    <Pressable accessibilityRole="button" className="min-h-11 justify-center" onPress={() => show("priority")}>
                      <Text className="text-caption font-bold text-rating-ink">Your priorities</Text>
                    </Pressable>
                  </View>
                  <View className="flex-row flex-wrap items-center gap-2">
                    <View className="h-12 w-12 items-center justify-center rounded-pill bg-surface-high">
                      <Text className="text-body font-bold text-text-secondary">{shop.name.split(" ").map(s => s[0]).join("").slice(0,2)}</Text>
                    </View>
                    {/* Too narrow for a whole word beside the price: the price takes its own line. */}
                    <View className="flex-1" style={{ minWidth: 120 * fontScale }}>
                      <Text className="text-h3 font-bold text-text-primary">{shop.name}</Text>
                      <Text className="text-caption text-text-secondary">{details(shop, timing.mode)}</Text>
                    </View>
                    {canRequest(shop, timing.mode) && <View className="ml-auto items-end">
                      <Text className="text-h3 text-rating-ink">{pinPesos(shop.price!.totalMinor)}</Text>
                      <Text className="text-caption text-text-secondary">Ready {readyTime(shop.readyAt!)}</Text>
                    </View>}
                  </View>
                  {canRequest(shop, timing.mode) && <PrinterPrice job={job} shop={shop} method={method} />}
                  {recommended && <Text className="text-caption text-text-secondary">Why: {pickReason(map?.pick ?? null)}</Text>}
                  {!shop.isOpenNow && shop.acceptStartsAt && <Text className="text-caption text-text-secondary">The 15 minutes start when the shop opens {dateWords(shop.acceptStartsAt, true)}.</Text>}
                  {canRequest(shop, timing.mode) ? !ready && !quote.error && <Text accessibilityLiveRegion="polite" className="text-caption text-text-secondary">
                    {busy ? "Sending your request…" : locating ? "Checking your location…" : "Checking the latest price…"}
                  </Text> : <Text className="text-body text-text-secondary">{unavailable(shop)}</Text>}
                </ScrollView>
                {canRequest(shop, timing.mode) ? <Action title={"Send order to " + shop.name} disabled={!ready} onPress={() => submit(shop)} /> :
                  <Action title={map?.pick ? "Back to GRIDGO’s pick" : "Pick a date instead"} onPress={map?.pick ? () => select("") : pickDate} />}
              </View>
            ) : map && quote.fresh ? (
              <ScrollView className="shrink grow-0" contentContainerStyle={{ gap: 10 }}>
                <Text className="text-center text-h2 text-text-primary">{timing.mode === "now" ? "No printer can take this Express order" : "No printer can meet this date"}</Text>
                {!!shops.length && <Text className="text-center text-body text-text-secondary">{shops.length} shops near you are on the map, but can’t take it right now. Tap one to see why.</Text>}
                {!!earliest(map) && <Text className="rounded-card bg-surface-variant p-3 text-caption text-text-primary">
                  <Text className="font-bold text-rating-ink">Earliest a shop can make it: </Text>{earliest(map)}</Text>}
                <Action title="Pick a date instead" onPress={pickDate} />
                <Text className="text-center text-caption text-text-secondary">Takes you back to Preview, When do you need it. Your specs stay.</Text>
              </ScrollView>
            ) : quote.loading && <Text className="text-body text-text-secondary">Checking printers…</Text>}
          {!!shop && <Pressable accessibilityRole="button" className="min-h-11 items-center justify-center" onPress={() => show("list")}>
            <Text className="text-body text-text-secondary">Or tap another shop on the map</Text>
          </Pressable>}
        </View>
      </View>
      {panel === "priority" && isCompleteRanking(map?.ranking) && <Priorities ranking={map.ranking} close={close}
        saved={() => { select(""); close(); quote.retry(); }} />}
      <Sheet open={panel === "method"} onClose={close} title="How you get it" subtitle={modes.length === 1
        ? method === "delivery" ? "This printer offers delivery only." : "This printer offers pickup only."
        : "Choose at Pay after the shop accepts."}>
        {modes.map(mode =>
          <Pressable key={mode} accessibilityRole="radio" accessibilityState={{ checked: method === mode }} className="min-h-14 justify-center px-4"
            onPress={() => { prefer(mode); close(); }}><Text className="text-body font-bold text-text-primary">{mode === "pickup" ? "Pick up" : "Deliver"}</Text></Pressable>)}
      </Sheet>
      <Sheet open={panel === "list"} onClose={close} title="Printers">
        <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 24 }}>
          <ScrollView horizontal contentContainerStyle={{ gap: 8 }}>
            {MAP_SORTS.map(s => <Chip key={s.value} label={s.chip} on={sort === s.value} onPress={() => order(s.value)} />)}
          </ScrollView>
          {sortShops(cards, sort).map(s => <Pressable key={s.supplierId} accessibilityRole="button"
            className="min-h-16 justify-center border-b border-outline" onPress={() => { remember(undefined); select(s.supplierId); close(); }}>
            <Text className="text-body font-bold text-text-primary">{s.name} · {s.selectable && s.price ? pinPesos(s.price.totalMinor) : unavailable(s)}</Text>
            <Text className="text-caption text-text-secondary">{details(s, timing.mode)}</Text>
          </Pressable>)}
        </ScrollView>
      </Sheet>
    </Screen>
  );
}
