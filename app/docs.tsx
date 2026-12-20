import { useFocusEffect, useRouter } from "expo-router";
import { Award, Book, FileText, IdCard, Image as ImageIcon, Layers, Notebook, Zap, type LucideIcon } from "lucide-react-native";
import { useCallback, useRef, useState } from "react";
import { ScrollView, Text, View } from "react-native";

import { ErrorState } from "@/components/ErrorState";
import { HomeEscape } from "@/components/HomeEscape";
import { GridgoPrice } from "@/components/GridgoPrice";
import { Pressable } from "@/components/Pressable";
import { SkeletonBlock } from "@/components/Skeleton";
import { Screen } from "@/components/Screen";
import { useFontScale } from "@/hooks/useFontScale";
import { useLiveRefresh } from "@/hooks/useLiveRefresh";
import { useStartPrintJob } from "@/hooks/useStartPrintJob";
import { useThemeColors } from "@/hooks/useTheme";
import * as api from "@/lib/api";
import { userFacingError } from "@/lib/copy";
import {
  DOCS_CATEGORY_CODE,
  DOCS_LINE,
  EXPRESS_DOCS,
  docsRows,
  expressDocsSummary,
  docsRowMeta,
  expressReadyLine,
  shopsLabel,
  type DocsGlyph,
  type DocsRow,
} from "@/lib/docsPage";
import { howSoonHref } from "@/lib/howSoon";
import { documentsHref, oneOrderOn } from "@/lib/oneOrder";
import { usePlatformSettings } from "@/store/platformSettings";
import { defaultPlaceDeps, resolveDefaultPlace, savedPlaceFrom } from "@/lib/expressPlace";
import { unitLine } from "@/lib/listing";
import { findCategory, type ProductCategory } from "@/lib/productCategories";
import { loadCategoryBoards } from "@/lib/shopBoards";
import { useHowSoon } from "@/store/howSoon";

const GLYPHS: Record<DocsGlyph, LucideIcon> = {
  document: FileText,
  booklet: Notebook,
  hardbound: Book,
  certificate: Award,
  photo: ImageIcon,
  layers: Layers,
  id: IdCard,
};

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
 * order flow and never carries the bolt. One screen, no page scroll on a
 * phone from 360x740 with today's catalogue.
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
      <ScrollView className="gg-screen" contentContainerStyle={{ paddingBottom: 32 }}>
        <View className="gg-page gap-2.5 pt-4">
          <Text className="text-body text-text-secondary">{DOCS_LINE}</Text>

          {error ? (
            <ErrorState label={boards?.length ? "Some products did not load" : "Products not loaded"} body={error} onRetry={() => void load()} />
          ) : null}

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
            <View className="gap-3" accessibilityRole="progressbar" accessibilityLabel="Loading document products">
              {[0, 1, 2].map((key) => (
                <SkeletonBlock key={key} className="h-20 w-full rounded-card" />
              ))}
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

function GlyphTile({ glyph, raised = false }: { glyph: DocsGlyph; raised?: boolean }) {
  const colors = useThemeColors();
  const Icon = GLYPHS[glyph];
  return (
    <View className={`h-11 w-11 items-center justify-center rounded-field ${raised ? "bg-surface-high" : "bg-surface-variant"}`}>
      <Icon size={20} color={colors.ratingInk} strokeWidth={1.75} />
    </View>
  );
}

function PriceColumn({ listing, unit, wrap = false }: { listing: api.CatalogItem; unit: string; wrap?: boolean }) {
  return (
    <View className={wrap ? "ml-auto items-end" : "max-w-[34%] shrink-0 items-end"}>
      <GridgoPrice
        clientMinor={listing.clientFromPriceMinor ?? null}
        supplierMinor={listing.fromPriceMinor}
        prefix="from "
        className="text-body font-bold text-text-primary"
        numberOfLines={wrap ? undefined : 1}
        waitingWidth="w-16"
      />
      <Text className="text-right text-caption text-text-secondary" numberOfLines={1}>
        {unit}
      </Text>
    </View>
  );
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
  const fontScale = useFontScale();
  // Android can shrink the details beside the price even with a large flex
  // basis. Give each its own row at large text so the tag can wrap intact.
  const stackPrice = fontScale > 1.25;
  return (
    <Pressable
      testID="docs-express"
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={["Documents, Express", EXPRESS_DOCS.line, readyLine].filter(Boolean).join(". ")}
      className="flex-row items-center gap-2.5 rounded-card bg-surface-variant px-3 py-2"
      style={({ pressed }) => ({ borderWidth: 2, borderColor: colors.actionYellow, opacity: pressed ? 0.7 : 1 })}
    >
      <GlyphTile glyph="document" raised />
      <View className={stackPrice ? "min-w-0 flex-1 flex-col gap-2.5" : "min-w-0 flex-1 flex-row flex-wrap items-center gap-2.5"}>
        <View style={stackPrice ? undefined : { flexBasis: 116 * fontScale, flexGrow: 1, flexShrink: 1 }}>
          <View className="flex-row flex-wrap items-center gap-2">
            <Text className="text-body-lg font-bold text-text-primary">{EXPRESS_DOCS.name}</Text>
            <View testID="docs-express-bolt" className="flex-row items-center gap-1 rounded-pill bg-action-yellow px-2 py-0.5">
              <Zap size={10} color={colors.actionYellowOn} fill={colors.actionYellowOn} strokeWidth={2} />
              <Text className="text-caption font-bold text-action-yellow-on">EXPRESS</Text>
            </View>
          </View>
          <Text className="text-caption text-text-secondary" numberOfLines={1}>
            {EXPRESS_DOCS.line}
          </Text>
          {readyLine ? (
            <Text className="text-caption font-bold text-success" numberOfLines={2}>
              {readyLine}
            </Text>
          ) : null}
        </View>
        {listing ? (
          <PriceColumn listing={listing} unit={unitLine(listing)} wrap />
        ) : loading ? (
          <SkeletonBlock className="h-10 w-16 rounded-field" />
        ) : null}
      </View>
    </Pressable>
  );
}

function ProductRow({ row, onPress }: { row: DocsRow; onPress: () => void }) {
  const meta = docsRowMeta(row);
  return (
    <Pressable
      testID={`docs-row-${row.code}`}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={[row.name, row.line, row.timeLine ? `Prints in ${row.timeLine}` : null, shopsLabel(row.shopCount)].filter(Boolean).join(". ")}
      className="flex-row items-center gap-2.5 rounded-card border border-outline bg-surface px-3 py-2"
      style={({ pressed }) => (pressed ? { opacity: 0.7 } : undefined)}
    >
      <GlyphTile glyph={row.glyph} />
      <View className="min-w-0 flex-1">
        <Text className="text-body-lg font-bold text-text-primary" numberOfLines={2}>
          {row.name}
        </Text>
        {row.line ? (
          <Text className="text-caption text-text-secondary" numberOfLines={1}>
            {row.line}
          </Text>
        ) : null}
        <Text className="text-caption font-bold text-text-secondary" numberOfLines={1}>
          {meta}
        </Text>
      </View>
      <PriceColumn listing={row.listing} unit={row.unit} />
    </Pressable>
  );
}
