import { useLiveRefresh } from "@/hooks/useLiveRefresh";
import { ChevronRight } from "lucide-react-native";
import { useCallback, useMemo, useRef, useState } from "react";
import { Text, View } from "react-native";
import { Pressable } from "@/components/Pressable";
import { Redirect, useFocusEffect, useLocalSearchParams, useRouter, type Href } from "expo-router";

import { CategoryHuntField } from "@/components/CategoryHuntField";
import { CategorySampleCard, CategorySampleRow } from "@/components/CategorySample";
import { CategoryViewToggle } from "@/components/CategoryViewToggle";
import { ErrorState } from "@/components/ErrorState";
import { CHAT_LIST_ROUTE } from "@/lib/chatThreads";
import { QuickActionIcon } from "@/components/QuickActionIcon";
import { HomeCategoryIcon } from "@/components/HomeCategoryIcon";
import { ShopHoursLine } from "@/components/ShopHoursLine";
import { FormScreen } from "@/components/FormScreen";
import { PlanExpressRow, PlanExpressTile } from "@/components/PlanExpressCard";
import { QuoteInvite } from "@/components/QuoteInvite";
import { SecondaryButton } from "@/components/SecondaryButton";
import { SkeletonBlock, SkeletonProductRows } from "@/components/Skeleton";
import { TourTarget } from "@/components/TourTarget";
import { useCategoryView } from "@/hooks/useCategoryView";
import { usePhotoLinkRefresh } from "@/hooks/usePhotoLinkRefresh";
import { useStartPrintJob } from "@/hooks/useStartPrintJob";
import { useThemeColors } from "@/hooks/useTheme";
import { useTourScreen } from "@/hooks/useTourScreen";
import * as api from "@/lib/api";
import { categoryGlyph } from "@/lib/categoryLook";
import { isHunting, subcategoryMatchesHunt } from "@/lib/categoryBrowse";
import { boardListings } from "@/lib/photoLinks";
import { userFacingError } from "@/lib/copy";
import { DOCS_CATEGORY_CODE } from "@/lib/docsPage";
import { canonicalCategoryCode, findCategory, type ProductCategory, type ProductSubcategory } from "@/lib/productCategories";
import { howSoonHref } from "@/lib/howSoon";
import { oneOrderOn, oneStartHref } from "@/lib/oneOrder";
import { usePlatformSettings } from "@/store/platformSettings";
import { planExpressFor, showsOperationsQuotes } from "@/lib/planExpress";
import { isQuotedProduct, newQuoteHref } from "@/lib/quoteRequests";
import {
  categoryBoardPages,
  orderableSubcategories,
  pickListingFor,
} from "@/lib/shopBoards";
import { subcategoryHoursView } from "@/lib/shopHours";
import { useHowSoon } from "@/store/howSoon";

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
  if (canonicalCategoryCode(categoryCode) === DOCS_CATEGORY_CODE) {
    return <Redirect href="/docs" />;
  }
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

  const [more, setMore] = useState(false);
  const boardSequence = useRef(0);
  const visiblePages = useRef(0);
  const loadBoards = useCallback(async ({ force = false } = {}) => {
    if (!categoryCode) return null;
    const sequence = ++boardSequence.current;
    const current = () => sequence === boardSequence.current;
    void api.getProductCategories().then((tree) => {
      if (current()) setCategories(tree);
    }).catch(() => undefined);
    const collected: api.ShopBoard[] = [];
    let pageCount = 0;
    let missing = false;
    try {
      for await (const page of categoryBoardPages(categoryCode, force)) {
        if (!current()) return null;
        pageCount++;
        collected.push(...page.boards);
        missing ||= page.unreadable.length > 0;
        // A retry or photo refresh keeps the wall already on screen while
        // rebuilding its earlier pages from the cache.
        if (pageCount >= visiblePages.current || !page.nextCursor) {
          visiblePages.current = pageCount;
          setBoards([...collected]);
          setMore(Boolean(page.nextCursor));
          setBoardsError(missing ? "Try again to see the remaining prints and prices." : null);
        }
        if (page.nextCursor) {
          await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
          if (!current()) return null;
        }
      }
      return boardListings(collected);
    } catch (e) {
      if (current()) setBoardsError(userFacingError(e, "Try again to see the remaining prints and prices."));
      return null;
    }
  }, [categoryCode]);

  useLiveRefresh(["catalog", "services", "availability"], loadBoards, { focusDelayMs: 0 });
  const heldListings = useMemo(() => (boards ? boardListings(boards) : null), [boards]);
  const onStalePhoto = usePhotoLinkRefresh(heldListings, loadBoards);

  useFocusEffect(useCallback(() => {
    return () => { boardSequence.current++; };
  }, []));

  const category = findCategory(categories, categoryCode);

  // Whiteprint and Digital Blueprint: "How soon do you need it?" first, then
  // Express "Your files" with the plan chosen, or this card the regular way.
  const openPlan = (subcategory: ProductSubcategory) => {
    const plan = category ? planExpressFor(category.code, subcategory) : null;
    if (!plan || !category) return;
    if (oneOrderOn(usePlatformSettings.getState().settings)) return router.push(oneStartHref(category.code, subcategory.code, true));
    useHowSoon.getState().open();
    router.push(howSoonHref({ plan: plan.planType, category: category.code, subcategory: subcategory.code }));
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
  const shownQuoted = quotesShown ? huntedQuoted : [];
  const split = huntedOnBoards.length > 0 && shownQuoted.length > 0 && !hunting;
  const huntMissed = hunting && huntedOnBoards.length === 0 && shownQuoted.length === 0;
  // Search and the wall/list switch earn their place only on a long page (UX review C-14).
  const longPage = onBoards.length + (quotesShown ? quotedByOperations.length : 0) > CATEGORY_TOOLS_FROM;
  const tools = longPage || hunting;
  // A wall preference saved on a large category must not strand a short
  // category in the grid when its search and view controls are hidden.
  const showWall = view === "wall" && tools;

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

  // Compare the same projected hours across the complete, visible list.
  // Unknown hours and pauses must never be mistaken for a shared reopening.
  const now = new Date();
  const hours = huntedOnBoards.map(({ code }) => boards ? subcategoryHoursView(boards, code, now) : null);
  const first = hours[0];
  const sharedHours = complete && hours.length > 1 && first?.kind === "closed" &&
    hours.every((item) => item?.kind === first.kind && item.label === first.label)
    ? first : null;

  return (
    <FormScreen overScrollMode="never">
      <View className="gg-page pb-16 pt-2">
        <View className="flex-row items-center gap-3">
          <HomeCategoryIcon glyph={categoryGlyph(category)} express={false} />
          <View className="min-w-0 flex-1 gap-1">
            <Text className="text-h3 font-bold text-text-primary" accessibilityRole="header" accessibilityLabel={category.name}>
              {hunting ? "Search results" : "Choose a product"}
            </Text>
            {sharedHours ? <ShopHoursLine view={sharedHours} /> : null}
          </View>
          {tools ? <CategoryViewToggle view={view} onViewChange={setView} /> : null}
        </View>

        {boardsError && !boards ? (
          <View className="mt-6">
            <ErrorState
              label="Prices not loaded"
              body={boardsError}
              onRetry={() => void loadBoards()}
            />
          </View>
        ) : null}

        {tools ? (
          <View className="mt-3">
            <CategoryHuntField
              value={hunt}
              onChange={setHunt}
              categoryName={category.name}
            />
          </View>
        ) : null}

        {!boards && !boardsError ? (
          <View
            className="mt-3"
            accessibilityRole="progressbar"
            accessibilityLabel="Loading today's samples"
          >
            {showWall ? (
              <View className="-mx-1.5 flex-row flex-wrap" testID="category-wall-loading">
                {[0, 1, 2, 3].map((key) => (
                  <View key={key} className="w-1/2 px-1.5 pb-3">
                    <SkeletonBlock className="h-56 w-full rounded-card" />
                  </View>
                ))}
              </View>
            ) : <SkeletonProductRows />}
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
          <View className="mt-4">
            {showWall ? (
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
                          hours={sharedHours ? null : hours[index]}
                          onPress={() => openPlan(subcategory)}
                          onStalePhoto={onStalePhoto}
                        />
                      ) : index === 0 ? (
                        <TourTarget step="pick">
                          <CategorySampleCard
                            subcategory={subcategory}
                            listing={pickListingFor(boards, subcategory.code)}
                            hours={sharedHours ? null : hours[index]}
                            onPress={() => startJob(category.code, subcategory.code)}
                            onStalePhoto={onStalePhoto}
                          />
                        </TourTarget>
                      ) : (
                        <CategorySampleCard
                          subcategory={subcategory}
                          listing={pickListingFor(boards, subcategory.code)}
                          hours={sharedHours ? null : hours[index]}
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
                        hours={sharedHours ? null : hours[index]}
                        onPress={() => openPlan(subcategory)}
                        onStalePhoto={onStalePhoto}
                      />
                    );
                  }
                  const row = (
                    <CategorySampleRow
                      key={subcategory.code}
                      subcategory={subcategory}
                      showExamples={hunting}
                      listing={pickListingFor(boards, subcategory.code)}
                      hours={sharedHours ? null : hours[index]}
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

        {boards && boardsError ? (
          <View className="mt-4">
            <ErrorState label="More prints could not load" body={boardsError} onRetry={() => void loadBoards()} />
          </View>
        ) : more ? (
          <Text className="mt-4 text-body text-text-secondary" accessibilityLiveRegion="polite">
            Loading more prints…
          </Text>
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
  const router = useRouter();
  return (
    <View className="mt-6 gap-3">
      {split ? (
        <Text className="text-h3 font-bold text-text-primary" accessibilityRole="header">By quote</Text>
      ) : null}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Contact GRIDGO for pricing in Chat"
        onPress={() => router.push(CHAT_LIST_ROUTE)}
        className="gg-touch flex-row items-center gap-2"
        style={({ pressed }) => (pressed ? { opacity: 0.7 } : undefined)}
      >
        <QuickActionIcon name="chat" size={27} disabled={false} />
        <Text className="min-w-0 flex-1 text-body font-medium text-text-primary">Contact GRIDGO for pricing</Text>
        <ChevronRight size={18} color={colors.textSecondary} aria-hidden />
      </Pressable>
      <View className="gap-3">
        {items.map((subcategory) =>
          isQuotedProduct(subcategory.code) ? (
            <Pressable
              key={subcategory.code}
              onPress={() => onRequestQuote(subcategory.code)}
              accessibilityRole="button"
              accessibilityLabel={`${subcategory.name}. Request a quote`}
              className="gg-card gg-touch flex-row items-center gap-3"
              style={({ pressed }) => (pressed ? { opacity: 0.7 } : undefined)}
            >
              <QuickActionIcon name="quote" size={40} disabled={false} />
              <View className="min-w-0 flex-1 gap-1">
                <Text className="text-body-lg font-bold text-text-primary">{subcategory.name}</Text>
                {subcategory.examples ? (
                  <Text className="text-caption text-text-secondary">{subcategory.examples}</Text>
                ) : null}
                <Text className="text-body font-bold text-text-primary">Request a quote</Text>
              </View>
              <ChevronRight size={18} color={colors.textMuted} strokeWidth={2} aria-hidden />
            </Pressable>
          ) : (
            <View key={subcategory.code} className="gap-1 px-1">
              <Text className="text-body-lg font-bold text-text-primary">{subcategory.name}</Text>
              {subcategory.examples ? (
                <Text className="text-caption text-text-secondary">{subcategory.examples}</Text>
              ) : null}
            </View>
          ),
        )}
      </View>
    </View>
  );
}
