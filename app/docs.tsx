import { useFocusEffect, useRouter } from "expo-router";
import { ChevronRight, Zap } from "lucide-react-native";
import { useCallback, useRef, useState } from "react";
import { ScrollView, Text, View } from "react-native";

import { ErrorState } from "@/components/ErrorState";
import { HomeEscape } from "@/components/HomeEscape";
import { HomeCategoryIcon } from "@/components/HomeCategoryIcon";
import { PrintSticker } from "@/components/PrintSticker";
import { GridgoPrice, gridgoPriceLabel } from "@/components/GridgoPrice";
import { Pressable } from "@/components/Pressable";
import { SkeletonBlock, SkeletonProductRows } from "@/components/Skeleton";
import { Screen } from "@/components/Screen";
import { useFontScale } from "@/hooks/useFontScale";
import { useLiveRefresh } from "@/hooks/useLiveRefresh";
import { useStartPrintJob } from "@/hooks/useStartPrintJob";
import { useThemeColors } from "@/hooks/useTheme";
import * as api from "@/lib/api";
import { userFacingError } from "@/lib/copy";
import {
  DOCS_CATEGORY_CODE,
  EXPRESS_DOCS,
  docsRows,
  expressDocsSummary,
  docsRowMeta,
  expressReadyLine,
  shopsLabel,
  type DocsRow,
} from "@/lib/docsPage";
import { howSoonHref } from "@/lib/howSoon";
import { documentsHref, oneOrderOn } from "@/lib/oneOrder";
import { usePlatformSettings, useServiceFeeRateBps } from "@/store/platformSettings";
import { defaultPlaceDeps, resolveDefaultPlace, savedPlaceFrom } from "@/lib/expressPlace";
import { unitLine } from "@/lib/listing";
import { findCategory, type ProductCategory } from "@/lib/productCategories";
import { loadCategoryBoards } from "@/lib/shopBoards";
import { useHowSoon } from "@/store/howSoon";

/**
 * The near place the Express count is read from, as Express itself defaults
 * (lib/expressPlace.ts): the phone's position when location is allowed, else
 * a saved place. Never asks here: Express asks at the step that needs it.
 */
async function nearPoint(): Promise<{ lat: number; lng: number } | null> {
  const found = await resolveDefaultPlace(false, defaultPlaceDeps(() => api.listAddresses())).catch(() => null);
  if (found?.kind === "here" || found?.kind === "saved") return { lat: found.place.lat, lng: found.place.lng };
  if (found?.kind !== "undecided") return null;
  const saved = savedPlaceFrom(await api.listAddresses().catch(() => [] as api.ClientAddress[]));
  return saved ? { lat: saved.lat, lng: saved.lng } : null;
}

/**
 * Docs (issue report 32D616D3, gridgo-client#485): Home's Docs circle opens
 * every document product. Express Documents is pinned on top with the bolt
 * and opens the Express upload; every other product below is the ordinary
 * order flow and never carries the bolt. Allow every price and description to wrap.
 */
export default function DocsScreen() {
  const router = useRouter();
  const startJob = useStartPrintJob();

  const [categories, setCategories] = useState<ProductCategory[]>(() => api.productCategoriesNow());
  const [boards, setBoards] = useState<api.ShopBoard[] | null>(null);
  const [shops, setShops] = useState<api.ExpressShop[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());

  const sequence = useRef(0);
  const load = useCallback(async () => {
    const mine = ++sequence.current;
    const shopsRead = nearPoint()
      .then((point) => (point ? api.listExpressShops(point, "nearest", "pickup", { acceptFirst: true }) : null))
      .catch(() => null);
    try {
      const [read, tree] = await Promise.all([
        loadCategoryBoards(DOCS_CATEGORY_CODE),
        api.getProductCategories().catch(() => null),
      ]);
      if (mine !== sequence.current) return;
      if (tree) setCategories(tree);
      setBoards(read.boards);
      setError(read.unreadable.length ? "Some document products could not be loaded. Try again to see the rest." : null);
    } catch (e) {
      if (mine !== sequence.current) return;
      setError(userFacingError(e, "GRIDGO could not read today's document products. Try again."));
    }
    const near = await shopsRead;
    if (mine !== sequence.current) return;
    setShops(near);
    setNow(Date.now());
  }, []);

  useLiveRefresh(["catalog", "services", "availability"], load, { refreshOnFocus: false });
  useFocusEffect(useCallback(() => {
    void load();
    return () => { sequence.current++; };
  }, [load]));

  const rows = boards ? docsRows(findCategory(categories, DOCS_CATEGORY_CODE), boards) : [];
  const express = expressDocsSummary(shops, boards ?? [], now);

  return (
    /*
      An ordinary pushed screen: the stack header names it and carries Back,
      so it slides in, swipes back on iPhone and answers Android Back like
      every other screen. Bottom only: the header has cleared the status bar.
    */
    <Screen edges={["bottom"]}>
      <HomeEscape />
      <ScrollView overScrollMode="never" className="gg-screen" contentContainerStyle={{ paddingBottom: 32 }}>
        <View className="gg-page pt-2">
          {error ? (
            <ErrorState label={boards?.length ? "Some products did not load" : "Products not loaded"} body={error} onRetry={() => void load()} />
          ) : null}

          <View className="mb-4 flex-row items-center gap-3">
            <HomeCategoryIcon glyph="book" express={false} />
            <Text className="min-w-0 flex-1 text-h3 font-bold text-text-primary" accessibilityRole="header">Choose a product</Text>
          </View>
          <ExpressRow
            listing={express.listing}
            readyLine={expressReadyLine(express)}
            loading={!boards && !error}
            onPress={() => {
              if (oneOrderOn(usePlatformSettings.getState().settings)) return router.push(documentsHref());
              useHowSoon.getState().open();
              router.push(howSoonHref());
            }}
          />

          {!boards && !error ? (
            <View className="mt-3" accessibilityRole="progressbar" accessibilityLabel="Loading document products">
              <SkeletonProductRows count={3} icon />
            </View>
          ) : null}

          {rows.map((row) => (
            <ProductRow
              key={row.code}
              row={row}
              onPress={() => startJob(row.listing.categoryCode || DOCS_CATEGORY_CODE, row.code)}
            />
          ))}
        </View>
      </ScrollView>
    </Screen>
  );
}

function PriceLine({ listing, unit, express = false }: { listing: api.CatalogItem; unit: string; express?: boolean }) {
  return (
    <View className="flex-row flex-wrap items-baseline gap-x-1">
      <GridgoPrice
        clientMinor={listing.clientFromPriceMinor}
        supplierMinor={listing.fromPriceMinor}
        prefix="from "
        className={express ? "text-body font-bold text-action-yellow-on" : "text-body font-bold text-text-primary"}
      />
      <Text className={express ? "text-caption text-action-yellow-on" : "text-caption text-text-secondary"}>{unit}</Text>
    </View>
  );
}

function usePriceLabel(listing: api.CatalogItem | null, unit: string) {
  const rate = useServiceFeeRateBps();
  if (!listing) return null;
  const price = gridgoPriceLabel(listing.fromPriceMinor, rate, listing.clientFromPriceMinor);
  return price === "price loading" || price === "no price" ? price : `from ${price} ${unit}`;
}

function ExpressRow({
  listing,
  readyLine,
  loading,
  onPress,
}: {
  listing: api.CatalogItem | null;
  readyLine: string | null;
  loading: boolean;
  onPress: () => void;
}) {
  const colors = useThemeColors();
  const unit = listing ? unitLine(listing) : "";
  const price = usePriceLabel(listing, unit);
  const large = useFontScale() > 1.25;
  return (
    <Pressable
      testID="docs-express"
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={["Documents, Express", EXPRESS_DOCS.line, price, readyLine].filter(Boolean).join(". ")}
      className="flex-row items-center gap-3 rounded-card bg-action-yellow p-3"
      style={({ pressed }) => (pressed ? { opacity: 0.75 } : undefined)}
    >
      {!large ? <PrintSticker name="document" size={46} /> : null}
      <View className="min-w-0 flex-1 gap-1">
        <View className="flex-row flex-wrap items-center gap-x-2 gap-y-1">
          <Text className="text-body-lg font-bold text-action-yellow-on">{EXPRESS_DOCS.name}</Text>
          <View testID="docs-express-bolt" className="flex-row items-center gap-1 rounded-pill bg-action-yellow-on px-2 py-0.5">
            <Zap size={12} color={colors.actionYellow} fill={colors.actionYellow} />
            <Text className="text-caption font-bold text-action-yellow">EXPRESS</Text>
          </View>
        </View>
        <Text className="text-caption text-action-yellow-on">{EXPRESS_DOCS.line}</Text>
        {listing ? <PriceLine listing={listing} unit={unit} express /> : loading ? (
          <SkeletonBlock className="h-5 w-24 rounded-field" />
        ) : null}
        {readyLine ? <Text className="text-caption font-medium text-action-yellow-on">{readyLine}</Text> : null}
      </View>
      <ChevronRight size={18} color={colors.actionYellowOn} />
    </Pressable>
  );
}

function ProductRow({ row, onPress }: { row: DocsRow; onPress: () => void }) {
  const colors = useThemeColors();
  const price = usePriceLabel(row.listing, row.unit);
  const large = useFontScale() > 1.25;
  return (
    <Pressable
      testID={`docs-row-${row.code}`}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={[row.name, row.line, price, row.timeLine ? `Prints in ${row.timeLine}` : null, shopsLabel(row.shopCount)].filter(Boolean).join(". ")}
      className="mt-3 flex-row items-center gap-3 rounded-card border border-outline-subtle bg-surface p-3"
      style={({ pressed }) => (pressed ? { opacity: 0.65 } : undefined)}
    >
      {!large ? <PrintSticker name={row.glyph} size={44} /> : null}
      <View className="min-w-0 flex-1 gap-0.5">
        <Text className="text-body-lg font-bold text-text-primary">{row.name}</Text>
        <PriceLine listing={row.listing} unit={row.unit} />
        {row.line ? <Text className="text-caption text-text-secondary">{row.line}</Text> : null}
        <Text className="text-caption text-text-secondary">{docsRowMeta(row)}</Text>
      </View>
      <ChevronRight size={18} color={colors.textMuted} />
    </Pressable>
  );
}
