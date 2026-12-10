import { Check, ChevronLeft, ChevronRight, Clock, House, MapPin, Search, Store, Trophy, X, type LucideIcon } from "lucide-react-native";
import { useState } from "react";
import { ScrollView, Text, TextInput, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Pressable } from "@/components/Pressable";
import { Sheet } from "@/components/Sheet";
import { useThemeColors, useThemeName } from "@/hooks/useTheme";
import type { ExpressShop } from "@/lib/api";
import type { ExpressFulfilment } from "@/lib/express";
import {
  activeFilterCount,
  applyFilters,
  filterCounts,
  isClosedPrice,
  MAP_SORTS,
  NO_FILTERS,
  panelActionState,
  PAYMENT_OPTIONS,
  pinPesos,
  priceHistogram,
  SERVICE_OPTIONS,
  SORT_NOTE,
  type MapFilters,
  type MapSort,
  type PriceBasis,
  type PrinterKind,
} from "@/lib/printerMap";

function Radio({ selected }: { selected: boolean }) {
  return (
    <View
      className={selected ? "h-7 w-7 items-center justify-center rounded-pill border-2 border-accent" : "h-7 w-7 rounded-pill border-2 border-outline"}
    >
      {selected ? <View className="h-3.5 w-3.5 rounded-pill bg-accent" /> : null}
    </View>
  );
}

/** Sort by: the five orders, and that a decline follows the same order. */
export function SortPanel({
  open,
  onClose,
  sort,
  pages,
  count,
  availableCount,
  noShopSummary,
  onOrderRegular,
  onSort,
}: {
  open: boolean;
  onClose: () => void;
  sort: MapSort;
  pages: number | null;
  /** Null while the search for this place has not answered: no count to show (gridgo-client#546). */
  count: number | null;
  /** Open printers before active filters; used to distinguish closed-at-night from filtered-out. */
  availableCount?: number;
  /** Honest reason when no shop can take an Express job right now (never "Show 0 print shops"). */
  noShopSummary?: string | null;
  /** Starts the regular order flow when no shop can take Express right now. */
  onOrderRegular?: () => void;
  onSort: (sort: MapSort) => void;
}) {
  const totalAvailable = availableCount ?? (count ?? 0);
  const action = panelActionState({
    kind: "sort",
    settled: count != null,
    totalAvailable,
    matchingCount: count ?? 0,
    hasActiveFilters: false,
    canOrderRegular: Boolean(onOrderRegular),
  });
  const handleAction = () => {
    onClose();
    if (action.mode === "regular") onOrderRegular?.();
  };
  return (
    <Sheet open={open} onClose={onClose} title="Sort by" header="plain" maxHeightRatio={0.9}>
      <View className="px-6" accessibilityRole="radiogroup" accessibilityLabel="Sort by">
        {MAP_SORTS.map((option) => (
          <Pressable
            key={option.value}
            onPress={() => onSort(option.value)}
            accessibilityRole="radio"
            accessibilityState={{ selected: sort === option.value }}
            accessibilityLabel={`${option.label}. ${option.detail(pages)}`}
            className="min-h-14 flex-row items-center gap-3 border-b border-outline-subtle py-3"
          >
            <View className="min-w-0 flex-1">
              <Text className="text-body-lg font-bold text-text-primary">{option.label}</Text>
              <Text className="text-body text-text-secondary">{option.detail(pages)}</Text>
            </View>
            <Radio selected={sort === option.value} />
          </Pressable>
        ))}
        <Text className="pt-3 text-body text-text-secondary">{SORT_NOTE}</Text>
        {count != null && totalAvailable === 0 && noShopSummary ? (
          <Text className="pt-2 text-body font-medium text-text-primary">{noShopSummary}</Text>
        ) : null}
        <Pressable onPress={handleAction} accessibilityRole="button" className="gg-btn-primary mt-4">
          <Text className="text-button text-action-yellow-on">{action.label}</Text>
        </Pressable>
      </View>
    </Sheet>
  );
}

/** Pick up or Deliver, and the place it is measured from or delivered to. */
export function FulfilmentPanel({
  open,
  onClose,
  fulfilment,
  placeLabel,
  onFulfilment,
  onChangePlace,
}: {
  open: boolean;
  onClose: () => void;
  fulfilment: ExpressFulfilment;
  placeLabel: string | null;
  onFulfilment: (fulfilment: ExpressFulfilment) => void;
  onChangePlace: () => void;
}) {
  const colors = useThemeColors();
  const rows: { value: ExpressFulfilment; label: string; detail: string }[] = [
    { value: "pickup", label: "Pick up", detail: "Collect it yourself · no minimum" },
    { value: "delivery", label: "Deliver", detail: "A rider brings it · totals include delivery" },
  ];
  return (
    <Sheet open={open} onClose={onClose} title="Pick up or deliver" header="plain">
      <View className="px-6" accessibilityRole="radiogroup" accessibilityLabel="Pick up or deliver">
        {rows.map((row) => (
          <Pressable
            key={row.value}
            onPress={() => onFulfilment(row.value)}
            accessibilityRole="radio"
            accessibilityState={{ selected: fulfilment === row.value }}
            accessibilityLabel={`${row.label}. ${row.detail}`}
            className="min-h-14 flex-row items-center gap-3 border-b border-outline-subtle py-3"
          >
            <View className="min-w-0 flex-1">
              <Text className="text-body-lg font-bold text-text-primary">{row.label}</Text>
              <Text className="text-body text-text-secondary">{row.detail}</Text>
            </View>
            <Radio selected={fulfilment === row.value} />
          </Pressable>
        ))}
        <Pressable
          onPress={onChangePlace}
          accessibilityRole="button"
          accessibilityLabel={`${fulfilment === "delivery" ? "Deliver to" : "Near"} ${placeLabel ?? "nowhere yet"}. Change`}
          className="min-h-14 flex-row items-center gap-3 py-3"
        >
          <MapPin size={20} color={colors.textSecondary} strokeWidth={2} aria-hidden />
          <View className="min-w-0 flex-1">
            <Text className="text-caption text-text-muted">{fulfilment === "delivery" ? "Deliver to" : "Near"}</Text>
            <Text className="text-body font-medium text-text-primary" numberOfLines={1}>
              {placeLabel ?? "Choose a place"}
            </Text>
          </View>
          <Text className="text-body font-bold text-text-primary underline">Change</Text>
        </Pressable>
      </View>
    </Sheet>
  );
}

function Tile({
  icon: Icon,
  tint,
  label,
  selected,
  onPress,
}: {
  icon: LucideIcon;
  tint: string;
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  const colors = useThemeColors();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: selected }}
      accessibilityLabel={label}
      className={
        selected
          ? "flex-1 items-center gap-2 rounded-card border-2 border-accent bg-surface px-2 py-3"
          : "flex-1 items-center gap-2 rounded-card border border-outline bg-surface px-2 py-3"
      }
    >
      <View className="h-12 w-12 items-center justify-center rounded-field" style={{ backgroundColor: tint }}>
        <Icon size={24} color={colors.printerMarkInk} strokeWidth={2.25} aria-hidden />
      </View>
      <Text className="text-body font-medium text-text-primary" numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

function Segment<T extends string>({
  options,
  value,
  onChange,
  label,
  compact,
}: {
  options: { value: T; label: string; icon?: LucideIcon; tint?: string }[];
  value: T;
  onChange: (value: T) => void;
  label: string;
  compact?: boolean;
}) {
  return (
    <View
      className={compact ? "flex-row rounded-pill bg-surface-variant p-1" : "flex-row rounded-card border border-outline p-1"}
      accessibilityRole="radiogroup"
      accessibilityLabel={label}
    >
      {options.map((option) => {
        const on = option.value === value;
        const Icon = option.icon;
        return (
          <Pressable
            key={option.value}
            onPress={() => onChange(option.value)}
            accessibilityRole="radio"
            accessibilityState={{ selected: on }}
            accessibilityLabel={option.label}
            className={
              compact
                ? on
                  ? "min-h-9 items-center justify-center rounded-pill bg-surface px-4"
                  : "min-h-9 items-center justify-center rounded-pill px-4"
                : on
                  ? "min-h-12 flex-1 flex-row items-center justify-center gap-1.5 rounded-field border-2 border-accent"
                  : "min-h-12 flex-1 flex-row items-center justify-center gap-1.5 rounded-field"
            }
          >
            {Icon ? <Icon size={16} color={option.tint} strokeWidth={2.25} aria-hidden /> : null}
            <Text className={on ? "text-body font-bold text-text-primary" : "text-body text-text-secondary"}>{option.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** The Price filter: GRIDGO's prices as a histogram; a tap on a bar moves the nearer edge to it. */
function PriceRange({
  cards,
  filters,
  onChange,
  short,
  emptyLine,
}: {
  cards: ExpressShop[];
  filters: MapFilters;
  onChange: (next: MapFilters) => void;
  /** A short phone draws the bars lower so the panel fits without scrolling. */
  short?: boolean;
  emptyLine?: string;
}) {
  const colors = useThemeColors();
  const histogram = priceHistogram(cards, filters.priceBasis);
  if (!histogram) return <Text className="text-body text-text-secondary">{emptyLine ?? "No prices yet for this order."}</Text>;
  const low = filters.minMinor ?? histogram.minMinor;
  const high = filters.maxMinor ?? histogram.maxMinor;
  const tallest = Math.max(1, ...histogram.buckets.map((bucket) => bucket.count));
  const step = (edge: "min" | "max", direction: 1 | -1) => {
    const edges = histogram.buckets.map((bucket) => (edge === "min" ? bucket.fromMinor : bucket.toMinor));
    const current = edge === "min" ? low : high;
    const index = Math.max(0, edges.findIndex((value) => value >= current));
    const next = edges[Math.min(edges.length - 1, Math.max(0, index + direction))];
    onChange(edge === "min" ? { ...filters, minMinor: Math.min(next, high) } : { ...filters, maxMinor: Math.max(next, low) });
  };
  return (
    <View className="gap-1">
      <View className={short ? "h-12 flex-row items-end gap-1" : "h-20 flex-row items-end gap-1"}>
        {histogram.buckets.map((bucket) => {
          const inside = bucket.toMinor >= low && bucket.fromMinor <= high;
          return (
            <Pressable
              key={bucket.fromMinor}
              onPress={() => {
                const middle = (low + high) / 2;
                onChange(
                  bucket.fromMinor < middle
                    ? { ...filters, minMinor: bucket.fromMinor }
                    : { ...filters, maxMinor: bucket.toMinor },
                );
              }}
              accessibilityRole="button"
              accessibilityLabel={`${bucket.count} from ${pinPesos(bucket.fromMinor)} to ${pinPesos(bucket.toMinor)}`}
              className="h-full flex-1 justify-end"
            >
              <View
                style={{
                  height: `${Math.max(8, (bucket.count / tallest) * 100)}%`,
                  backgroundColor: inside && bucket.count ? colors.actionYellow : colors.outline,
                  borderTopLeftRadius: 2,
                  borderTopRightRadius: 2,
                }}
              />
            </Pressable>
          );
        })}
      </View>
      <View className="flex-row justify-between">
        <Text
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel={`Minimum ${pinPesos(low)}`}
          accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
          onAccessibilityAction={(event) => step("min", event.nativeEvent.actionName === "increment" ? 1 : -1)}
          className="text-body text-text-secondary"
        >
          Min <Text className="font-bold text-text-primary">{pinPesos(low)}</Text>
        </Text>
        <Text
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel={`Maximum ${pinPesos(high)}`}
          accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
          onAccessibilityAction={(event) => step("max", event.nativeEvent.actionName === "increment" ? 1 : -1)}
          className="text-body text-text-secondary"
        >
          Max <Text className="font-bold text-text-primary">{pinPesos(high)}</Text>
        </Text>
      </View>
    </View>
  );
}

function CheckRow({ label, detail, checked, onPress }: { label: string; detail?: string; checked: boolean; onPress: () => void }) {
  const colors = useThemeColors();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      accessibilityLabel={detail ? `${label}, ${detail}` : label}
      className="min-h-12 flex-row items-center gap-3 border-b border-outline-subtle py-2"
    >
      <View className="min-w-0 flex-1">
        <Text className="text-body-lg font-medium text-text-primary">{label}</Text>
        {detail ? <Text className="text-caption text-text-muted">{detail}</Text> : null}
      </View>
      <View className={checked ? "h-6 w-6 items-center justify-center rounded-field bg-accent" : "h-6 w-6 rounded-field border-2 border-outline"}>
        {checked ? <Check size={15} color={colors.accentOn} strokeWidth={3} aria-hidden /> : null}
      </View>
    </Pressable>
  );
}

function GroupRow({ title, value, onPress }: { title: string; value: string; onPress: () => void }) {
  const colors = useThemeColors();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${title}: ${value}`}
      className="min-h-14 flex-row items-center gap-3 border-t border-outline-subtle py-2"
    >
      <View className="min-w-0 flex-1">
        <Text className="text-body-lg font-bold text-text-primary">{title}</Text>
        <Text className="text-body text-text-secondary" numberOfLines={1}>
          {value}
        </Text>
      </View>
      <ChevronRight size={20} color={colors.textPrimary} strokeWidth={2} aria-hidden />
    </Pressable>
  );
}

function toggle<T>(list: T[], value: T): T[] {
  return list.includes(value) ? list.filter((item) => item !== value) : [...list, value];
}

/** Every filter as one searchable list: what "Search all filters" finds. */
function allFilterOptions(draft: MapFilters, counts: ReturnType<typeof filterCounts>) {
  return [
    { key: "verified", label: "Verified", count: counts.verified, on: draft.verified, apply: (f: MapFilters) => ({ ...f, verified: !f.verified }) },
    { key: "open", label: "Open now", count: counts.openNow, on: draft.openNow, apply: (f: MapFilters) => ({ ...f, openNow: !f.openNow }) },
    { key: "top", label: "Top Shops", count: counts.topShops, on: draft.topShops, apply: (f: MapFilters) => ({ ...f, topShops: !f.topShops }) },
    {
      key: "shop",
      label: "Shop",
      count: counts.shop,
      on: draft.printerType === "shop",
      apply: (f: MapFilters) => ({ ...f, printerType: (f.printerType === "shop" ? "any" : "shop") as PrinterKind }),
    },
    {
      key: "home",
      label: "Home printer",
      count: counts.home,
      on: draft.printerType === "home",
      apply: (f: MapFilters) => ({ ...f, printerType: (f.printerType === "home" ? "any" : "home") as PrinterKind }),
    },
    ...SERVICE_OPTIONS.map((option) => ({
      key: option.value,
      label: option.label,
      count: counts.services[option.value] ?? 0,
      on: draft.services.includes(option.value),
      apply: (f: MapFilters) => ({ ...f, services: toggle(f.services, option.value) }),
    })),
    ...PAYMENT_OPTIONS.map((option) => ({
      key: option.value,
      label: option.label,
      count: counts.payments[option.value] ?? 0,
      on: draft.payments.includes(option.value),
      apply: (f: MapFilters) => ({ ...f, payments: toggle(f.payments, option.value) }),
    })),
  ];
}

/**
 * Filters: a full panel over the map. Everything is applied on the phone to
 * the printers GRIDGO already sent, so "Show N printers" counts live.
 */
export function FiltersPanel({
  open,
  onClose,
  cards,
  filters,
  onApply,
  counting = true,
  noShopSummary,
  onOrderRegular,
}: {
  open: boolean;
  onClose: () => void;
  cards: ExpressShop[];
  filters: MapFilters;
  /**
   * False while the search for this place has not answered: the filters
   * still apply, but no count, histogram or price stands in for an answer
   * that has not come (gridgo-client#546).
   */
  counting?: boolean;
  /** Honest reason when no shop can take an Express job right now (never "Show 0 printers"). */
  noShopSummary?: string | null;
  /** Starts the regular order flow when no shop can take Express right now. */
  onOrderRegular?: () => void;
  onApply: (filters: MapFilters) => void;
}) {
  const colors = useThemeColors();
  const dark = useThemeName() === "dark";
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const short = height < 800;
  const [draft, setDraft] = useState(filters);
  const [query, setQuery] = useState("");
  const [group, setGroup] = useState<"services" | "payments" | null>(null);
  const [wasOpen, setWasOpen] = useState(open);
  if (wasOpen !== open) {
    // Each opening starts from what is applied now.
    setWasOpen(open);
    if (open) {
      setDraft(filters);
      setQuery("");
      setGroup(null);
    }
  }
  const counts = filterCounts(cards);
  const openPriceCards = cards.filter((card) => !isClosedPrice(card));
  const showing = applyFilters(cards, draft).length;
  const action = panelActionState({
    kind: "filters",
    settled: counting,
    totalAvailable: cards.length,
    matchingCount: showing,
    hasActiveFilters: activeFilterCount(draft) > 0,
    canOrderRegular: Boolean(onOrderRegular),
  });
  const handleAction = () => {
    if (action.disabled) return;
    if (action.mode === "regular") {
      onClose();
      onOrderRegular?.();
      return;
    }
    onApply(draft);
    onClose();
  };
  const matches = query.trim()
    ? allFilterOptions(draft, counts).filter((option) => option.label.toLowerCase().includes(query.trim().toLowerCase()))
    : null;
  const servicesValue = draft.services.length
    ? SERVICE_OPTIONS.filter((option) => draft.services.includes(option.value)).map((option) => option.label).join(", ")
    : "Stapling, binding, lamination, rush";
  const paymentsValue = draft.payments.length
    ? PAYMENT_OPTIONS.filter((option) => draft.payments.includes(option.value)).map((option) => option.label).join(", ")
    : "Cash at pickup, QR Ph";

  return (
    <Sheet open={open} onClose={onClose} title="Filters" header="none" maxHeightRatio={1}>
      <View style={{ height: height - insets.top, paddingBottom: Math.max(insets.bottom, 12) }}>
        <ScrollView
          className="flex-1"
          contentContainerClassName={short ? "gap-3 px-6 pb-3 pt-2" : "gap-4 px-6 pb-4 pt-3"}
          keyboardShouldPersistTaps="handled"
        >
          {short && !group ? null : (
            <View className="flex-row items-center justify-end">
              <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close filters" className="gg-touch items-center justify-center">
                <X size={26} color={colors.textPrimary} strokeWidth={2.25} aria-hidden />
              </Pressable>
            </View>
          )}
          {group ? (
            <>
              <Pressable onPress={() => setGroup(null)} accessibilityRole="button" accessibilityLabel="Back to filters" className="flex-row items-center gap-1">
                <ChevronLeft size={22} color={colors.textPrimary} strokeWidth={2.25} aria-hidden />
                <Text accessibilityRole="header" className="text-h2 text-text-primary">
                  {group === "services" ? "Services" : "Payment"}
                </Text>
              </Pressable>
              <View>
                {(group === "services" ? SERVICE_OPTIONS : PAYMENT_OPTIONS).map((option) => {
                  const list = group === "services" ? draft.services : draft.payments;
                  const count = (group === "services" ? counts.services : counts.payments)[option.value] ?? 0;
                  return (
                    <CheckRow
                      key={option.value}
                      label={option.label}
                      detail={counting ? `${count} ${count === 1 ? "printer" : "printers"}` : undefined}
                      checked={list.includes(option.value)}
                      onPress={() =>
                        setDraft(
                          group === "services"
                            ? { ...draft, services: toggle(draft.services, option.value) }
                            : { ...draft, payments: toggle(draft.payments, option.value) },
                        )
                      }
                    />
                  );
                })}
              </View>
            </>
          ) : (
            <>
              {short ? (
                // A short phone: the X shares the title's row, so the panel still fits without scrolling.
                <View className="flex-row items-center justify-between">
                  <Text accessibilityRole="header" className="text-h1 text-text-primary">
                    Filters
                  </Text>
                  <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close filters" className="gg-touch items-center justify-center">
                    <X size={26} color={colors.textPrimary} strokeWidth={2.25} aria-hidden />
                  </Pressable>
                </View>
              ) : (
                <Text accessibilityRole="header" className="text-h1 text-text-primary">
                  Filters
                </Text>
              )}
              <View className="h-14 flex-row items-center justify-center gap-2 rounded-pill bg-surface-variant px-5">
                <Search size={20} color={colors.textPrimary} strokeWidth={2.25} aria-hidden />
                <TextInput
                  value={query}
                  onChangeText={setQuery}
                  placeholder="Search all filters"
                  placeholderTextColor={colors.textPrimary}
                  accessibilityLabel="Search all filters"
                  className="min-w-0 text-body-lg text-text-primary"
                  style={{ flexShrink: 1, paddingVertical: 0, includeFontPadding: false, minWidth: query ? 200 : undefined }}
                />
              </View>
              {matches ? (
                <View>
                  {matches.length ? (
                    matches.map((option) => (
                      <CheckRow
                        key={option.key}
                        label={option.label}
                        detail={counting ? `${option.count} ${option.count === 1 ? "printer" : "printers"}` : undefined}
                        checked={option.on}
                        onPress={() => setDraft(option.apply(draft))}
                      />
                    ))
                  ) : (
                    <Text className="text-body text-text-secondary">No filter matches that.</Text>
                  )}
                </View>
              ) : (
                <>
                  <Text className="text-h3 text-text-primary">Recommended for you</Text>
                  <View className="flex-row gap-3">
                    <Tile icon={Check} tint={colors.verifiedTick} label="Verified" selected={draft.verified} onPress={() => setDraft({ ...draft, verified: !draft.verified })} />
                    <Tile icon={Clock} tint={colors.printerShop} label="Open now" selected={draft.openNow} onPress={() => setDraft({ ...draft, openNow: !draft.openNow })} />
                    <Tile icon={Trophy} tint={colors.printerHome} label="Top Shops" selected={draft.topShops} onPress={() => setDraft({ ...draft, topShops: !draft.topShops })} />
                  </View>
                  <Text className="text-h3 text-text-primary">Type of printer</Text>
                  <Segment<PrinterKind>
                    label="Type of printer"
                    value={draft.printerType}
                    onChange={(printerType) => setDraft({ ...draft, printerType })}
                    options={[
                      { value: "any", label: "Any type" },
                      { value: "shop", label: "Shop", icon: Store, tint: colors.printerShop },
                      { value: "home", label: "Home", icon: House, tint: colors.printerHome },
                    ]}
                  />
                  <View className="flex-row items-center justify-between">
                    <Text className="text-h3 text-text-primary">Price</Text>
                    <Segment<PriceBasis>
                      compact
                      label="Price by"
                      value={draft.priceBasis}
                      onChange={(priceBasis) => setDraft({ ...draft, priceBasis, minMinor: null, maxMinor: null })}
                      options={[
                        { value: "total", label: "Order total" },
                        { value: "perPage", label: "Per page" },
                      ]}
                    />
                  </View>
                  {counting ? (
                    <PriceRange
                      cards={openPriceCards}
                      filters={draft}
                      onChange={setDraft}
                      short={short}
                      emptyLine={openPriceCards.length === 0 && noShopSummary ? "No open shop prices right now." : undefined}
                    />
                  ) : (
                    <Text className="text-body text-text-secondary">Prices show once GRIDGO has found the printers.</Text>
                  )}
                  <View>
                    <GroupRow title="Services" value={servicesValue} onPress={() => setGroup("services")} />
                    <View className="border-b border-outline-subtle">
                      <GroupRow title="Payment" value={paymentsValue} onPress={() => setGroup("payments")} />
                    </View>
                  </View>
                </>
              )}
            </>
          )}
        </ScrollView>
        {counting && cards.length === 0 && noShopSummary ? (
          <View className="border-t border-outline-subtle bg-surface px-6 pt-3">
            <Text className="text-body text-text-secondary">{noShopSummary}</Text>
          </View>
        ) : null}
        <View
          className={
            counting && cards.length === 0 && noShopSummary
              ? "flex-row items-center justify-between gap-4 bg-surface px-6 pt-3"
              : "flex-row items-center justify-between gap-4 border-t border-outline-subtle bg-surface px-6 pt-3"
          }
        >
          <Pressable onPress={() => setDraft(NO_FILTERS)} accessibilityRole="button" className="gg-touch justify-center">
            <Text className="text-body-lg font-bold text-text-primary underline">Clear all</Text>
          </Pressable>
          <Pressable
            onPress={handleAction}
            disabled={action.disabled}
            accessibilityRole="button"
            accessibilityState={{ disabled: action.disabled }}
            className={
              action.disabled
                ? "gg-btn-primary gg-disabled px-6"
                : dark || action.mode === "regular"
                  ? "gg-btn-primary px-6"
                  : "min-h-12 items-center justify-center rounded-pill bg-accent px-6"
            }
          >
            <Text
              className={
                action.disabled || dark || action.mode === "regular"
                  ? "text-button text-action-yellow-on"
                  : "text-button text-accent-on"
              }
            >
              {action.label}
            </Text>
          </Pressable>
        </View>
      </View>
    </Sheet>
  );
}
