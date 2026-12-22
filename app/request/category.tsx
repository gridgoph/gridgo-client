import { SecondaryButton } from "@/components/SecondaryButton";
import { oneOrderOn } from "@/lib/oneOrder";
import { usePlatformSettings } from "@/store/platformSettings";
import { ServiceResults, serviceHref } from "@/components/oneOrder/Services";
import { useLiveRefresh } from "@/hooks/useLiveRefresh";
import { HomeCategoryIcon } from "@/components/HomeCategoryIcon";
import { PrintSticker } from "@/components/PrintSticker";
import { categoryExamples, categoryGlyph, categoryShortName } from "@/lib/categoryLook";
import { ChevronRight, X } from "lucide-react-native";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Pressable } from "@/components/Pressable";
import { Text, TextInput, View, type TextStyle } from "react-native";
import { useLocalSearchParams, useRouter, type Href } from "expo-router";

import { FormScreen } from "@/components/FormScreen";
import { QuoteInvite } from "@/components/QuoteInvite";
import { TourTarget } from "@/components/TourTarget";
import { useStartPrintJob } from "@/hooks/useStartPrintJob";
import { useThemeColors } from "@/hooks/useTheme";
import { useTourScreen } from "@/hooks/useTourScreen";
import * as api from "@/lib/api";
import { categoryHref } from "@/lib/docsPage";
import {
  searchSubcategories,
  SEARCH_MIN_CHARS,
  type ProductCategory,
  type ProductSubcategory,
} from "@/lib/productCategories";
import { isQuotedProduct, newQuoteHref } from "@/lib/quoteRequests";
import { useBasketGroupTarget } from "@/store/basketGroup";

// A step that throws while drawing shows a way on instead of closing the app.
export { OrderFlowErrorBoundary as ErrorBoundary } from "@/components/OrderFlowErrorBoundary";

/**
 * The front of the print request: what are you printing?
 *
 * This sits *ahead* of the four-step stepper rather than inside it. The stepper
 * specifies a job the client has already decided to make — product, size,
 * material, deadline, address. Deciding what to make is a different act, it is
 * the one place a client browses rather than fills in, and a reorder that knows its product skips it
 * entirely. Folding it in as a fifth pill would put five labels across a phone
 * and would make Details unreachable for someone who only wants to look.
 *
 * Browse the same illustrated families as Home, or search by product or example.
 */
export default function ChooseCategoryScreen() {
  const router = useRouter();
  const colors = useThemeColors();
  const startJob = useStartPrintJob();
  const unified = usePlatformSettings(s => oneOrderOn(s.settings));

  const [categories, setCategories] = useState<ProductCategory[]>(() => api.productCategoriesNow());
  // Home's dropdown hands its query over through "See all".
  const { q } = useLocalSearchParams<{ q?: string }>();
  // Choosing from every shop: an "Add more from Shop A" errand is over.
  // That control opens the group's own products (`app/request/add-more.tsx`).
  useEffect(() => {
    useBasketGroupTarget.getState().clear();
  }, []);
  const [query, setQuery] = useState(() => (typeof q === "string" ? q : ""));
  const [focused, setFocused] = useState(false);
  useTourScreen("pick");

  // Seed is already the tree. Refresh in the background; never blank the
  // picker on a taxonomy blip. Focus and live events read through the cache.
  const loadSequence = useRef(0);
  const load = useCallback(async () => {
    const sequence = ++loadSequence.current;
    const tree = await api.getProductCategories().catch(() => null);
    if (tree && sequence === loadSequence.current) setCategories(tree);
  }, []);

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- Invalidate the latest request on cleanup; this ref is a sequence counter, not a node.
    return () => { loadSequence.current++; };
  }, [load]);

  useLiveRefresh(["catalog"], load);

  const hits = useMemo(() => searchSubcategories(categories, query), [categories, query]);
  const searching = query.trim().length >= SEARCH_MIN_CHARS;

  // A search hit goes straight to the shop that prints it. Whether anyone does
  // is a question only the boards can answer, and the match screen answers it
  // in one cheap read — guessing here from the platform catalog would tell a
  // client "not priced yet" about a thing a shop has on its board today.
  const openSubcategory = (category: ProductCategory, subcategory: ProductSubcategory) => {
    startJob(category.code, subcategory.code);
  };

  return (
    /*
      A stack header already sits above this screen and has already cleared
      the status bar, so `edges={["top"]}` would inset it a second time and
      push the heading down a notch's worth. Bottom only, matching the sibling
      category screen.

      Through `FormScreen` for the search field: results grow under it, and
      once the list is longer than the screen the field has to be scrolled
      clear of the keyboard rather than left underneath it.
    */
    <FormScreen overScrollMode="never">
      <View className="gg-page pb-16 pt-2">
        {/* The one bold moment on this screen. Everything below stays quiet. */}
        <Text className="text-h2 text-text-primary">What are you printing?</Text>
        <Text className="mt-1 text-body text-text-secondary">
          Choose a category or search for a product.
        </Text>

        {/* Focus is shown on the whole field, not on the bare input inside
            it — a ring drawn inside the rounded box reads as a broken
            control. Never suppressed, just moved to the right element. */}
        <View
          className={
            focused
              ? "mt-4 flex-row items-center gap-2 rounded-pill border-2 border-accent bg-surface px-3"
              : "mt-4 flex-row items-center gap-2 rounded-pill border border-outline bg-surface px-3"
          }
        >
          <PrintSticker name="search" size={23} />
          <TextInput
            className="min-h-12 flex-1 text-body text-text-primary"
            style={NO_NATIVE_OUTLINE}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            value={query}
            onChangeText={setQuery}
            placeholder="Search flyers, shirts, documents…"
            placeholderTextColor={colors.textMuted}
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="search"
            accessibilityLabel="Search what GRIDGO prints"
          />
          {query ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Clear search"
              onPress={() => setQuery("")}
              className="gg-touch items-center justify-center"
            >
              <X size={18} color={colors.textSecondary} strokeWidth={2} />
            </Pressable>
          ) : null}
        </View>

        {searching && unified ? (
          <View className="mt-4"><ServiceResults query={query} category="" pick={(service, box) => router.push(serviceHref(query, service, box))} /></View>
        ) : searching ? (
          <SearchResults
            hits={hits}
            query={query.trim()}
            onPick={openSubcategory}
            onBrowse={() => setQuery("")}
            onRequestQuote={(code) => router.push(newQuoteHref(code) as Href)}
          />
        ) : (
          <View className="mt-4 gg-card-flush px-3">
            {categories.map((category, index) => {
              const card = (
                <CategoryCard
                  key={category.code}
                  category={category}
                  divided={index > 0}
                  onPress={() => router.push(unified ? { pathname: "/services", params: { category: category.code } } : categoryHref(category.code))}
                />
              );
              return index === 0 ? (
                <TourTarget key={category.code} step="pick">
                  {card}
                </TourTarget>
              ) : (
                card
              );
            })}
          </View>
        )}
      </View>
    </FormScreen>
  );
}

function CategoryCard({
  category,
  divided,
  onPress,
}: {
  category: ProductCategory;
  divided: boolean;
  onPress: () => void;
}) {
  const colors = useThemeColors();
  const examples = categoryExamples(category);
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={[category.name, examples].filter(Boolean).join(". ")}
      accessibilityHint={category.bestFor ? `Best for ${category.bestFor}` : undefined}
      className={`flex-row items-center gap-3 py-4 ${divided ? "border-t border-outline-subtle" : ""}`}
      style={({ pressed }) => ({ opacity: pressed ? 0.65 : 1 })}
    >
      <HomeCategoryIcon glyph={categoryGlyph(category)} express={false} />
      <View className="min-w-0 flex-1 gap-1">
        <Text className="text-body-lg font-bold text-text-primary">{categoryShortName(category)}</Text>
        <Text className="text-body text-text-secondary">{examples || category.bestFor}</Text>
      </View>
      <ChevronRight size={18} color={colors.textMuted} aria-hidden />
    </Pressable>
  );
}

function SearchResults({
  hits,
  query,
  onPick,
  onBrowse,
  onRequestQuote,
}: {
  hits: { category: ProductCategory; subcategory: ProductSubcategory }[];
  query: string;
  onPick: (category: ProductCategory, subcategory: ProductSubcategory) => void;
  onBrowse: () => void;
  onRequestQuote: (productType: string) => void;
}) {
  // Signage and 3D printing have no list price: they are quoted (gridgo-api#226).
  const quoted = hits.find(({ subcategory }) => isQuotedProduct(subcategory.code))?.subcategory ?? null;
  if (!hits.length) {
    return (
      <View className="mt-8 gg-panel gap-3 py-8">
        <Text className="text-center text-body-lg font-medium text-text-primary">
          Nothing matches “{query}”
        </Text>
        <Text className="text-center text-body text-text-muted">
          Try another product name or browse the categories.
        </Text>
        <SecondaryButton label="Browse the categories" onPress={onBrowse} className="self-center px-6" />
      </View>
    );
  }

  return (
    <View className="mt-4 gap-3">
      <Text className="text-overline text-text-muted">
        {hits.length} {hits.length === 1 ? "MATCH" : "MATCHES"}
      </Text>
      {hits.map(({ category, subcategory }) => (
        <SubcategoryResult
          key={`${category.code}/${subcategory.code}`}
          category={category}
          subcategory={subcategory}
          onPress={() => onPick(category, subcategory)}
        />
      ))}
      {quoted ? (
        <QuoteInvite name={quoted.name} onPress={() => onRequestQuote(quoted.code)} />
      ) : null}
    </View>
  );
}

function SubcategoryResult({
  category,
  subcategory,
  onPress,
}: {
  category: ProductCategory;
  subcategory: ProductSubcategory;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${subcategory.name}, in ${category.name}`}
      className="gg-card"
    >
      {({ pressed }) => (
        <>
          <Text className="text-overline text-text-muted">
            {category.name.toUpperCase()}
          </Text>
          <Text className="mt-1 text-body-lg font-medium text-text-primary">
            {subcategory.name}
          </Text>
          {subcategory.examples ? (
            <Text className="mt-1 text-caption text-text-muted">{subcategory.examples}</Text>
          ) : null}
          {pressed ? <View pointerEvents="none" className="gg-pressed absolute inset-0 rounded-card" /> : null}
        </>
      )}
    </Pressable>
  );
}

/**
 * The wrapper carries the focus ring, so the input must not draw its own.
 * `outlineStyle` is a react-native-web style with no native counterpart, hence
 * the cast — there is no className for it.
 */
const NO_NATIVE_OUTLINE = { outlineStyle: "none" } as unknown as TextStyle;
