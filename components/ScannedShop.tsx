import { useRootNavigationState, useRouter } from "expo-router";
import { ArrowLeft, Store } from "lucide-react-native";
import { useState } from "react";
import { Pressable, ScrollView, Text, View, useWindowDimensions } from "react-native";
import { Screen } from "@/components/Screen";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ShopProfilePanel, useShopProfileOnMap } from "@/components/express/ShopProfile";
import { ServiceSymbol } from "@/components/express/ShopProfileParts";
import { PrimaryButton } from "@/components/PrimaryButton";
import { Sheet } from "@/components/Sheet";
import { useThemeColors } from "@/hooks/useTheme";
import { listExpressShops } from "@/lib/api";
import { requestCurrentLocation } from "@/lib/deviceLocation";
import { distanceLabel } from "@/lib/express";
import { documentsHref, oneOrderOn, oneStartHref } from "@/lib/oneOrder";
import type { CodeShop, ShopResolution } from "@/lib/shopCode";
import { openTillWords, serviceFromWords } from "@/lib/shopProfile";
import { usePlatformSettings } from "@/store/platformSettings";
import { useDesignPreview } from "@/store/designPreview";
import { useExpress } from "@/store/express";

// A sign can open above another order, including during upload. Two
// Express routes would share one draft and Back would clear it for both.
function busyDraft(s: ReturnType<typeof useExpress.getState>) {
  return !!(s.step !== "files" || s.files.length || s.prints.length || s.links.length || s.linkOpen || s.uploads.length ||
    s.group || s.sample || s.rerouteFor || s.paperOriginal || s.planPreset || s.scheduledDate ||
    s.removed || s.supplierId || s.draft.status !== "idle" || s.leaving);
}

function ShopRow({ shop, open }: { shop: CodeShop; open?: () => void }) {
  const hours = openTillWords({ isOpenNow: true, closesAt: shop.closesAt });
  const details = [shop.distanceMeters == null ? null : distanceLabel(shop.distanceMeters), hours].filter(Boolean);
  return (
    <Pressable accessibilityRole={open ? "button" : undefined} disabled={!open} onPress={open}
      className="gg-card flex-row items-center gap-3">
      <View className="h-11 w-11 items-center justify-center rounded-field bg-action-yellow">
        <Text className="text-body-lg font-brand text-action-yellow-on">
          {shop.name.trim().split(/\s+/).map(part => part[0]).join("").slice(0, 2).toUpperCase()}
        </Text>
      </View>
      <View className="flex-1">
        <Text className="text-body-lg font-bold text-text-primary">{shop.name}</Text>
        {!!details.length && <Text className="text-body text-text-secondary">{details.join(" · ")}</Text>}
      </View>
      {open && <Text className="rounded-pill bg-surface-variant px-3 py-1 text-caption font-bold text-success">Open</Text>}
    </Pressable>
  );
}

function ShopDetails({ shop, back }: { shop: CodeShop; back: () => void }) {
  const router = useRouter();
  const { entry, tab, open, retry } = useShopProfileOnMap(shop.supplierId, "open");
  const [profile, showProfile] = useState(false);
  const { height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const colors = useThemeColors();
  // A full profile can also advertise products that cannot be ordered
  // through this sign. Keep the counter's filtered list when we have it.
  const services = shop.services.length
    ? shop.services.map(service => ({ ...service, symbol: entry?.profile?.services.find(s => s.serviceKey === service.serviceKey)?.symbol ?? "print" }))
    : entry?.profile?.services ?? [];
  const documents = services.some(s => ["document_printing", "documents", "docs"].includes(s.serviceKey));
  const plans = !documents && services.some(s => ["blueprint_cad_plotting", "plans"].includes(s.serviceKey));
  const one = usePlatformSettings(s => oneOrderOn(s.settings));
  // The picker and the link validator can be in flight before a file
  // appears in the store. Treat every mounted Express route as occupied.
  const stack = useRootNavigationState();
  const mounted = stack?.routes.some(route => route.name === "express/index");
  const draftOpen = useExpress(busyDraft);
  const blocked = !one && (mounted || draftOpen);
  const order = () => {
    const single = oneOrderOn(usePlatformSettings.getState().settings);
    if ((!documents && !plans) || (!single && (mounted || busyDraft(useExpress.getState())))) return;
    const scannedShop = shop.supplierId;
    const href = plans ? oneStartHref("", null, true) : documentsHref();
    router.push(single
      ? { ...href, params: { ...href.params, scannedShop } }
      : { pathname: "/express", params: { scannedShop, ...(plans ? { plan: "whiteprint" } : {}) } });
  };
  return (
    <Screen>
      <ScrollView contentContainerClassName="gap-3 px-4 pt-2 pb-6">
        <View className="flex-row items-center gap-1">
          <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={back} className="h-11 w-11 items-center justify-center">
            <ArrowLeft color={colors.textPrimary} />
          </Pressable>
          <Text accessibilityRole="header" className="text-h3 font-brand text-text-primary">Order here</Text>
        </View>
        <ShopRow shop={shop} />
        {!!services.length && <>
          <Text className="mt-2 text-body font-bold text-text-primary">Shop prices</Text>
          <View className="gg-card-flush">
            {services.map(service => {
              const price = serviceFromWords(service);
              return (
                <View key={service.serviceKey} className="flex-row items-center gap-3 border-b border-outline px-4 py-3">
                  <ServiceSymbol symbol={service.symbol} />
                  <View className="flex-1">
                    <Text className="text-body font-bold text-text-primary">{service.name}</Text>
                    {!!price?.unit && <Text className="text-caption text-text-secondary">{price.unit}</Text>}
                  </View>
                  {!!price && <Text className="text-body-lg font-brand text-text-primary">{price.price}</Text>}
                </View>
              );
            })}
          </View>
        </>}
        {entry && <Pressable accessibilityRole="button" onPress={() => { open("services"); showProfile(true); }} className="gg-btn">
          <Text className="text-body font-bold text-text-primary">View shop profile →</Text>
        </Pressable>}
      </ScrollView>
      <View className="gap-2 border-t border-outline bg-surface p-4">
        {blocked || (!documents && !plans) ? <>
          <Text className="text-center text-body text-text-secondary">{blocked
            ? "Finish or close your current order before starting another."
            : "File upload is only available for Documents and Plans."}</Text>
          <PrimaryButton label="Go back" onPress={back} tall />
        </> : <>
          <PrimaryButton label="Upload your file" onPress={order} tall />
          <Text className="text-center text-caption text-text-secondary">Check availability and the final price before you order.</Text>
        </>}
      </View>
      <Sheet open={profile && !!tab} title="Shop profile" header="none" maxHeightRatio={0.94} onClose={() => showProfile(false)}>
        <ShopProfilePanel card={shop} entry={entry} tab={tab ?? "services"} onTab={open} onRetry={retry}
          onClose={() => showProfile(false)} height={(height - insets.top - insets.bottom) * 0.86}
          action={<View className="p-4"><PrimaryButton label="Back to prices" onPress={() => showProfile(false)} /></View>} />
      </Sheet>
    </Screen>
  );
}

export function ScannedShop({ result, back, refresh }: { result: ShopResolution; back: () => void; refresh: () => void }) {
  const colors = useThemeColors();
  const [selected, select] = useState<CodeShop | null>(null);
  const [nearby, setNearby] = useState<CodeShop[]>([]);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const session = useDesignPreview(s => s.session);

  async function findNearby() {
    setBusy(true);
    try {
      const here = await requestCurrentLocation();
      if (here.status !== "ok") return setMessage(here.status === "denied"
        ? "Allow location for GRIDGO in your phone settings, then try again."
        : "Couldn’t find your location. Try again or scan another shop code.");
      const gate = useDesignPreview.getState();
      if (!gate.enabled || gate.session !== session) return;
      const shops = await listExpressShops(here.point, "nearest", "pickup", { acceptFirst: true });
      const rows = shops.filter(shop => shop.printerType !== "home" && shop.isOpenNow !== false)
        .map(shop => ({ ...shop, services: [], closesAt: null }));
      setNearby(rows);
      setMessage(rows.length ? "" : "No other open shops found near you.");
    } catch {
      setMessage("Couldn’t load nearby shops. Try again.");
    } finally {
      setBusy(false);
    }
  }

  if (result.status === "open") return <ShopDetails shop={result.shop} back={back} />;
  if (selected) return <ShopDetails shop={selected} back={() => select(null)} />;
  return (
    <Screen>
      <ScrollView contentContainerClassName="gap-3 px-4 pt-2 pb-6">
        <View className="flex-row items-center gap-1">
          <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={back} className="h-11 w-11 items-center justify-center">
            <ArrowLeft color={colors.textPrimary} />
          </Pressable>
          <Text className="text-h3 text-text-primary">Code {result.code}</Text>
        </View>
        <View className="items-center gap-3 py-8">
          <Store color={colors.textPrimary} size={84} strokeWidth={1.6} fill={colors.actionYellow} />
          <Text accessibilityRole="header" className="text-center text-display font-brand text-text-primary">Not taking orders right now</Text>
          <Text className="text-center text-body-lg text-text-secondary">You can check again later or choose another shop.</Text>
        </View>
        {result.nearest && <>
          <Text className="text-body font-bold text-text-primary">Nearest open shop</Text>
          <ShopRow shop={result.nearest} open={() => select(result.nearest)} />
        </>}
        {!!nearby.length && <Text className="text-body font-bold text-text-primary">Shops near you</Text>}
        {nearby.map(shop => <ShopRow key={shop.supplierId} shop={shop} open={() => select(shop)} />)}
        {!!message && <Text accessibilityRole="alert" className="text-body text-text-secondary">{message}</Text>}
        <Pressable accessibilityRole="button" onPress={refresh} className="gg-btn">
          <Text className="text-body font-bold text-text-primary">Check again</Text>
        </Pressable>
      </ScrollView>
      <View className="border-t border-outline bg-surface p-4">
        <PrimaryButton label={busy ? "Finding shops…" : "See shops near you"} busy={busy} disabled={busy} onPress={findNearby} tall />
      </View>
    </Screen>
  );
}
