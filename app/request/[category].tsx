import { useLiveRefresh } from "@/hooks/useLiveRefresh";
import { ChevronRight } from "lucide-react-native";
import { useCallback, useMemo, useRef, useState } from "react";
import { Text, View } from "react-native";
import { Pressable } from "@/components/Pressable";
import { useFocusEffect, useLocalSearchParams, useRouter, type Href } from "expo-router";

import { CategoryHuntField } from "@/components/CategoryHuntField";
import { CategorySampleCard, CategorySampleRow } from "@/components/CategorySample";
import { CategoryViewToggle } from "@/components/CategoryViewToggle";
import { ErrorState } from "@/components/ErrorState";
import { FormScreen } from "@/components/FormScreen";
import { PlanExpressRow, PlanExpressTile } from "@/components/PlanExpressCard";
import { QuoteInvite } from "@/components/QuoteInvite";
import { SecondaryButton } from "@/components/SecondaryButton";
import { SkeletonBlock } from "@/components/Skeleton";
import { TourTarget } from "@/components/TourTarget";
import { useCategoryView } from "@/hooks/useCategoryView";
import { usePhotoLinkRefresh } from "@/hooks/usePhotoLinkRefresh";
import { useStartPrintJob } from "@/hooks/useStartPrintJob";
import { useThemeColors } from "@/hooks/useTheme";
import { useTourScreen } from "@/hooks/useTourScreen";
import * as api from "@/lib/api";
import { isHunting, subcategoryMatchesHunt } from "@/lib/categoryBrowse";
import { boardListings } from "@/lib/photoLinks";
import { userFacingError } from "@/lib/copy";
import { findCategory, type ProductCategory, type ProductSubcategory } from "@/lib/productCategories";
import { expressPlanHref, planExpressFor, showsOperationsQuotes } from "@/lib/planExpress";
import { isQuotedProduct, newQuoteHref } from "@/lib/quoteRequests";
import {
  loadCategoryBoards,
  orderableSubcategories,
  pickListingFor,
} from "@/lib/shopBoards";
import { subcategoryHoursView } from "@/lib/shopHours";

// A step that throws while drawing shows a way on instead of closing the app.
export { OrderFlowErrorBoundary as ErrorBoundary } from "@/components/OrderFlowErrorBoundary";

/** Above this many products, the page offers search and the wall/list switch. */
export const CATEGORY_TOOLS_FROM = 8;

/**
 * One category, as a wall of samples or a list of quotes.
 *
 * A client picking flyers is looking at printed work, the same way a shop looks
 * at its own board — so the photo is the tile and the text-only rows are gone.
 * Search hunts those samples. Wall and list are the same two drawings the shop
 * already uses, without the plus or the filters: a client is choosing, not
 * stocking.
 *
 * The split is still what a shop is printing today versus what only Operations
 * can quote, read from the shops' own boards.
 *
 * On Specialized & Prototyping, Whiteprint and Digital Blueprint print in
 * minutes, so their cards open Express Plans instead of the scheduling flow,
 * and the quotes are switched off for now (gridgo-client#505).
 */
export default function CategoryScreen() {
  const { category: categoryCode } = useLocalSearchParams<{ category: string }>();
  return <Category key={categoryCode} categoryCode={categoryCode} />;
}

function Category({ categoryCode }: { categoryCode: string }) {
  const router = useRouter();
  const startJob = useStartPrintJob();
  const [view, setView] = useCategoryView();
  const [hunt, setHunt] = useState("");
  useTourScreen("pick");

  const [categories, setCategories] = useState<ProductCategory[]>(() => api.productCategoriesNow());
  const [boards, setBoards] = useState<api.ShopBoard[] | null>(null);
  const [boardsError, setBoardsError] = useState<string | null>(null);

  const pages = useRef(1);
  const [more, setMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const boardSequence = useRef(0);
  const showPage = useCallback((read: Awaited<ReturnType<typeof loadCategoryBoards>>) => {
    setBoards(read.boards);
    setMore(Boolean(read.nextCursor));
    setBoardsError(read.unreadable.length ? "Some prices could not be loaded. Try again to see the remaining prints." : null);
  }, []);
  const loadBoards = useCallback(async () => {
    const sequence = ++boardSequence.current;
    if (!categoryCode) return;
    void api.getProductCategories().then((tree) => {
      if (sequence === boardSequence.current) setCategories(tree);
    }).catch(() => undefined);
    try {
      const read = await loadCategoryBoards(categoryCode, { pages: pages.current });
      if (sequence !== boardSequence.current) return;
      showPage(read);
    } catch (e) {
      if (sequence !== boardSequence.current) return;
      setBoardsError(
        userFacingError(e, "GRIDGO could not read today's prices, so this list may be short."),
      );
    } finally {
      if (sequence === boardSequence.current) setLoadingMore(false);
    }
  }, [categoryCode, showPage]);

  // Focus and catalog invalidations share one queue. A hint arriving during
  // the first board read schedules a fresh read after that wall is visible.
  useLiveRefresh(["catalog", "services", "availability"], loadBoards, { focusDelayMs: 0 });

  // The wall's photo links expire five minutes after the read. Coming back to
  // the app on an old read re-reads the boards, and a tile failing on an
  // expired link re-reads them past the cache, instead of latching "This photo
  // will not load".
  const heldListings = useMemo(() => (boards ? boardListings(boards) : null), [boards]);
  const rereadBoards = useCallback(async ({ force }: { force: boolean }) => {
    if (!categoryCode) return null;
    const sequence = boardSequence.current;
    const read = await loadCategoryBoards(categoryCode, { force, pages: pages.current });
    if (sequence !== boardSequence.current) return null;
    showPage(read);
    return boardListings(read.boards);
  }, [categoryCode, showPage]);
  const onStalePhoto = usePhotoLinkRefresh(heldListings, rereadBoards);

  useFocusEffect(useCallback(() => {
    return () => { boardSequence.current++; };
  }, []));

  const category = findCategory(categories, categoryCode);

  // Whiteprint and Digital Blueprint: Express "Your files" with the plan chosen.
  const openPlan = (subcategory: ProductSubcategory) => {
    const plan = category ? planExpressFor(category.code, subcategory) : null;
    if (plan) router.push(expressPlanHref(plan.planType));
  };

  const listed = useMemo(
    () => (boards ? orderableSubcategories(boards) : null),
    [boards],
  );

  const onBoards = listed
    ? category?.subcategories.filter((entry) => listed.has(entry.code)) ?? []
    : category?.subcategories ?? [];
  const complete = listed && !more && !boardsError;
  const quotedByOperations = complete
    ? category?.subcategories.filter((entry) => !listed.has(entry.code)) ?? []
    : [];

  const huntedOnBoards = onBoards.filter((entry) =>
    subcategoryMatchesHunt(entry, boards ? pickListingFor(boards, entry.code) : null, hunt),
  );
  const huntedQuoted = quotedByOperations.filter((entry) =>
    subcategoryMatchesHunt(entry, null, hunt),
  );
  const hunting = isHunting(hunt);
  const quotesShown = showsOperationsQuotes(categoryCode);
  // A listed signage or 3D job can still be one-off work: it can be quoted (gridgo-api#226).
  const customOnBoards = quotesShown
    ? huntedOnBoards.find((subcategory) => isQuotedProduct(subcategory.code)) ?? null
    : null;
  const split = huntedOnBoards.length > 0 && huntedQuoted.length > 0 && !hunting;
  const shownQuoted = quotesShown ? huntedQuoted : [];
  const huntMissed = hunting && huntedOnBoards.length === 0 && shownQuoted.length === 0;
  // Search and the wall/list switch earn their place only on a long page (UX review C-14).
  const longPage = onBoards.length + (quotesShown ? quotedByOperations.length : 0) > CATEGORY_TOOLS_FROM;
  const tools = longPage || hunting;

  if (!category) {
    return (
      <FormScreen>
        <View className="gg-page gap-4 pt-6">
          <ErrorState
            label="Category not found"
            body="This category is no longer listed. Go back and choose from what GRIDGO prints today."
            retryLabel="Back to categories"
            onRetry={() => router.back()}
          />
        </View>
      </FormScreen>
    );
  }

  return (
    <FormScreen>
      {/* The Docs layout on every category (UX review C-14): its short name in the header (`categoryHeaderTitle`), one line under it. */}
      <View className="gg-page pb-16 pt-2">
        <Text className="text-body text-text-secondary" numberOfLines={2} accessibilityRole="header" accessibilityLabel={category.name}>
          {category.bestFor || category.name}
        </Text>

        {boardsError ? (
          <View className="mt-6">
            <ErrorState
              label="Prices not loaded"
              body={boardsError}
              onRetry={() => void loadBoards()}
            />
          </View>
        ) : null}

        <View className="mt-6 gap-3">
          <View className="flex-row items-center gap-3">
            <View className="min-w-0 flex-1">
              {listed && huntedOnBoards.length > 0 ? (
                <Text className="text-overline text-text-muted">
                  {split ? "GRIDGO PRINTS THESE NOW" : "ON PRESS TODAY"}
                </Text>
              ) : null}
            </View>
            {tools ? <CategoryViewToggle view={view} onViewChange={setView} /> : null}
          </View>
          {tools ? (
            <CategoryHuntField
              value={hunt}
              onChange={setHunt}
              categoryName={category.name}
            />
          ) : null}
        </View>

        {!boards && !boardsError ? (
          <View
            className="mt-3"
            accessibilityRole="progressbar"
            accessibilityLabel="Loading today's samples"
          >
            <View className="-mx-1.5 flex-row flex-wrap">
              {[0, 1, 2, 3].map((key) => (
                <View key={key} className="w-1/2 px-1.5 pb-3">
                  <SkeletonBlock className="h-56 w-full rounded-card" />
                </View>
              ))}
            </View>
          </View>
        ) : null}

        {complete && huntMissed ? (
          <View className="mt-3 gap-3 rounded-card border border-outline bg-surface p-4">
            <Text className="text-body text-text-secondary">
              Nothing in this category matches. Try a different word.
            </Text>
            <SecondaryButton label="Clear search" onPress={() => setHunt("")} />
          </View>
        ) : null}

        {boards && huntedOnBoards.length ? (
          <View className="mt-3">
            {view === "wall" ? (
              <View className="-mx-1.5 flex-row flex-wrap">
                {huntedOnBoards.map((subcategory, index) => {
                  const plan = planExpressFor(category.code, subcategory);
                  return (
                    <View key={subcategory.code} className="w-1/2 px-1.5 pb-3">
                      {/* The tour lights the first sample: one tile says "tap a
                          photo" without pointing at the whole wall. */}
                      {plan ? (
                        <PlanExpressTile
                          name={subcategory.name}
                          plan={plan}
                          listing={pickListingFor(boards, subcategory.code)}
                          hours={subcategoryHoursView(boards, subcategory.code)}
                          onPress={() => openPlan(subcategory)}
                          onStalePhoto={onStalePhoto}
                        />
                      ) : index === 0 ? (
                        <TourTarget step="pick">
                          <CategorySampleCard
                            subcategory={subcategory}
                            listing={pickListingFor(boards, subcategory.code)}
                            hours={subcategoryHoursView(boards, subcategory.code)}
                            onPress={() => startJob(category.code, subcategory.code)}
                            onStalePhoto={onStalePhoto}
                          />
                        </TourTarget>
                      ) : (
                        <CategorySampleCard
                          subcategory={subcategory}
                          listing={pickListingFor(boards, subcategory.code)}
                          hours={subcategoryHoursView(boards, subcategory.code)}
                          onPress={() => startJob(category.code, subcategory.code)}
                          onStalePhoto={onStalePhoto}
                        />
                      )}
                    </View>
                  );
                })}
              </View>
            ) : (
              <View className="gap-3">
                {huntedOnBoards.map((subcategory, index) => {
                  const plan = planExpressFor(category.code, subcategory);
                  if (plan) {
                    return (
                      <PlanExpressRow
                        key={subcategory.code}
                        name={subcategory.name}
                        plan={plan}
                        listing={pickListingFor(boards, subcategory.code)}
                        hours={subcategoryHoursView(boards, subcategory.code)}
                        onPress={() => openPlan(subcategory)}
                        onStalePhoto={onStalePhoto}
                      />
                    );
                  }
                  const row = (
                    <CategorySampleRow
                      key={subcategory.code}
                      subcategory={subcategory}
                      listing={pickListingFor(boards, subcategory.code)}
                      hours={subcategoryHoursView(boards, subcategory.code)}
                      onPress={() => startJob(category.code, subcategory.code)}
                      onStalePhoto={onStalePhoto}
                    />
                  );
                  return index === 0 ? (
                    <TourTarget key={subcategory.code} step="pick">
                      {row}
                    </TourTarget>
                  ) : (
                    row
                  );
                })}
              </View>
            )}
          </View>
        ) : null}

        {boards && customOnBoards ? (
          <View className="mt-6">
            <QuoteInvite name={customOnBoards.name} onPress={() => router.push(newQuoteHref(customOnBoards.code) as Href)} />
          </View>
        ) : null}

        {complete && !hunting && huntedOnBoards.length === 0 && shownQuoted.length === 0 ? (
          <View className="mt-3 rounded-card border border-outline bg-surface p-4">
            <Text className="text-body text-text-secondary">
              Nothing here is on a press right now. Check back soon.
            </Text>
          </View>
        ) : null}

        {more && !boardsError ? (
          <SecondaryButton
            label={loadingMore ? "Loading prints…" : "Show more prints"}
            disabled={loadingMore}
            onPress={() => {
              if (loadingMore) return;
              pages.current++;
              setLoadingMore(true);
              void loadBoards();
            }}
          />
        ) : null}

        {shownQuoted.length ? (
          <QuotedPanel
            items={shownQuoted}
            split={split}
            onRequestQuote={(code) => router.push(newQuoteHref(code) as Href)}
          />
        ) : null}
      </View>
    </FormScreen>
  );
}

function QuotedPanel({
  items,
  split,
  onRequestQuote,
}: {
  items: ProductSubcategory[];
  split: boolean;
  /** Signage and 3D printing are quoted in the app (gridgo-api#226). */
  onRequestQuote: (code: string) => void;
}) {
  const colors = useThemeColors();
  return (
    <View className="mt-8 gap-3">
      {split ? (
        <Text className="text-overline text-text-muted">QUOTED BY OPERATIONS</Text>
      ) : null}
      <Text className="text-body text-text-secondary">
        GRIDGO prints {split ? "these too" : "these"}. None of them is on a press
        today, so Operations quotes them with you directly.
      </Text>
      <View className="gg-panel gap-4">
        {items.map((subcategory) =>
          isQuotedProduct(subcategory.code) ? (
            <Pressable
              key={subcategory.code}
              onPress={() => onRequestQuote(subcategory.code)}
              accessibilityRole="button"
              accessibilityLabel={`${subcategory.name}. Request a quote`}
              className="gg-touch flex-row items-center gap-3"
              style={({ pressed }) => (pressed ? { opacity: 0.7 } : undefined)}
            >
              <View className="min-w-0 flex-1 gap-1">
                <Text className="text-body-lg text-text-primary">{subcategory.name}</Text>
                {subcategory.examples ? (
                  <Text className="text-caption text-text-muted">{subcategory.examples}</Text>
                ) : null}
                <Text className="text-body font-medium text-text-primary">Request a quote</Text>
              </View>
              <ChevronRight size={18} color={colors.textMuted} strokeWidth={2} aria-hidden />
            </Pressable>
          ) : (
            <View key={subcategory.code} className="gap-1">
              <Text className="text-body-lg text-text-primary">{subcategory.name}</Text>
              {subcategory.examples ? (
                <Text className="text-caption text-text-muted">{subcategory.examples}</Text>
              ) : null}
            </View>
          ),
        )}
      </View>
    </View>
  );
}
