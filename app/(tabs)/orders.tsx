import { usePendingRequests } from "@/hooks/usePendingRequests";
import { RequestRow } from "@/components/orderFlow/RequestRow";
import { useLiveRefresh } from "@/hooks/useLiveRefresh";
import { useCallback, useMemo, useRef, useState } from "react";
import { RefreshControl, Text, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Pressable } from "@/components/Pressable";
import { TabScreen } from "@/components/TabScreen";
import { EmptyState } from "@/components/EmptyState";
import { ErrorState } from "@/components/ErrorState";
import { PrintSticker } from "@/components/PrintSticker";
import { OrderCard } from "@/components/OrderCard";
import { OrderFilterBar } from "@/components/OrderFilterBar";
import { ScreenHeader } from "@/components/ScreenHeader";
import { KEYBOARD_CARET_GAP } from "@/components/FormScreen";
import { SkeletonOrderList } from "@/components/Skeleton";
import { ReorderPicker } from "@/components/ReorderPicker";
import { useReorder } from "@/hooks/useReorder";
import { useRowsInSteps } from "@/hooks/useRowsInSteps";
import { usePullToRefresh } from "@/hooks/usePullToRefresh";
import { tabScreenContentPadding } from "@/components/GridgoTabBar";
import type * as api from "@/lib/api";
import { userFacingError } from "@/lib/copy";
import {
  DEFAULT_ORDER_SORT,
  ORDER_CONTROLS_MIN,
  emptyResultBody,
  filterLabel,
  filterCounts,
  isDoneOrder,
  orderDetailPath,
  visibleOrders,
  type OrderFilter,
  type OrderSort,
} from "@/lib/orderList";
import { useVisibleOrders } from "@/hooks/useVisibleOrders";
import { refreshRecentOrders } from "@/lib/recentOrders";
import { useActionableClock } from "@/hooks/useActionableClock";
import { needsClientNow } from "@/lib/actionable";
import { readyByDate, READY_TIME_EXPLANATION } from "@/lib/readyTime";
import { useSession } from "@/store/session";
import { KEYBOARD_DISMISS_MODE } from "@/lib/keyboardDismiss";

/**
 * Every job the client has sent.
 *
 * Grouping by who it is waiting on is the structure that earns its place —
 * "waiting on you" is the difference between a list you skim and a list you
 * act on — so it survives every filter except the ones that already answer the
 * same question.
 *
 * Search, filters and sort appear only once there are enough jobs to hunt
 * through. Three jobs are read, not searched, and a control bar over them is
 * furniture around an answer already on screen.
 */
export default function OrdersScreen() {
  const owner = useSession((state) => state.user?.id);
  return <OrdersList key={owner} />;
}

const EMPTY_ORDERS: api.Order[] = [];

function OrdersList() {
  const router = useRouter();
  const tabPad = tabScreenContentPadding(useSafeAreaInsets().bottom);
  const requests = usePendingRequests();
  const { reorder, picker } = useReorder();

  const { orders: snapshot, updating } = useVisibleOrders();
  const orders = snapshot ?? EMPTY_ORDERS;
  const [error, setError] = useState<string | null>(null);
  const loading = snapshot == null && !error;
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<OrderFilter>("all");
  const [sort, setSort] = useState<OrderSort>(DEFAULT_ORDER_SORT);

  // Home's "N more jobs need you" opens this tab on the jobs it counted, even
  // when the tab was left on another filter or a search (review of #555).
  const asked = useLocalSearchParams<{ filter?: string; at?: string }>();
  const [answeredAsk, setAnsweredAsk] = useState<string | null>(null);
  if (asked.filter === "needs_you" && (asked.at ?? "") !== answeredAsk) {
    setAnsweredAsk(asked.at ?? "");
    setFilter("needs_you");
    setQuery("");
  }

  const loadSequence = useRef(0);
  const load = useCallback(async () => {
    const sequence = ++loadSequence.current;
    setError(null);
    try {
      await refreshRecentOrders();
    } catch (e) {
      if (sequence !== loadSequence.current) return;
      setError(userFacingError(e, "Could not load orders. Check your connection and try again."));
    }
  }, []);

  useLiveRefresh(["orders"], load, { refreshOnFocus: false });
  // Pull down to refresh: the same read as focus, which shares one already out.
  const pull = usePullToRefresh(load);

  useFocusEffect(
    useCallback(() => {
      void load();
      return () => { loadSequence.current++; };
    }, [load]),
  );

  // One set with Home: an Express payment past its minutes is not waiting on the client (review of #555).
  const clock = useActionableClock(snapshot);
  const counts = useMemo(() => filterCounts(orders, clock), [orders, clock]);
  const visible = useMemo(
    () => visibleOrders(orders, { filter, sort, query }, clock),
    [orders, filter, sort, query, clock],
  );

  /*
    "Waiting on you" is its own heading — unless the filter already means it.
    Splitting a list of two jobs, both of which need the client, under a
    heading that says so is a heading that says nothing.
  */
  const splitByOwner = filter !== "needs_you" && filter !== "payment_due";
  const needsClient = splitByOwner ? visible.filter((o) => needsClientNow(o, clock)) : [];
  const notWaiting = splitByOwner ? visible.filter((o) => !needsClientNow(o, clock)) : visible;
  /*
    On All, finished work (completed, paid out, cancelled) sits under its own
    heading after what is still moving, as the shop's All jobs does (Astra,
    885C-48C8-B10B). Delivered and check-window orders stay with the active
    ones: the client can still report. The Active and Done filters already
    mean one side, so they are not split again.
  */
  const separateDone = filter === "all";
  const everythingElse = separateDone ? notWaiting.filter((o) => !isDoneOrder(o)) : notWaiting;
  const finishedOrders = separateDone ? notWaiting.filter(isDoneOrder) : [];
  // A long history is drawn top first (`useRowsInSteps`): the three groups are
  // one list, cut where the drawing has reached, so a heading arrives with its
  // first card and nothing is ever out of order.
  const rows = useRowsInSteps(visible.length, `${filter}\n${sort}\n${query}`);
  const needsClientDrawn = needsClient.slice(0, rows.count);
  const everythingElseDrawn = everythingElse.slice(0, Math.max(0, rows.count - needsClient.length));
  const finishedDrawn = finishedOrders.slice(
    0,
    Math.max(0, rows.count - needsClient.length - everythingElse.length),
  );
  const showControls = orders.length >= ORDER_CONTROLS_MIN;
  // No filter bar under four jobs, but Home's shortcut can still leave a filter on: say so, and undo it.
  const requestsOnly = filter === "needs_you" && requests.length > 0 && !visible.length;
  const narrowed = !showControls && (filter !== "all" || query.trim() !== "");

  return (
    <TabScreen>
      {/* The search field makes this a screen you type on, so it opens through
          the keyboard-aware scroll like every other one — the tab bar sits at
          the bottom and a covered field would be invisible behind it. */}
      <KeyboardAwareScrollView
        overScrollMode="never"
        className="gg-screen"
        bottomOffset={KEYBOARD_CARET_GAP}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode={KEYBOARD_DISMISS_MODE}
        onScroll={rows.onScroll}
        refreshControl={<RefreshControl {...pull} />}
        testID="orders-scroll"
      >
        <View className="gg-page pt-2" style={{ paddingBottom: tabPad }}>
          <ScreenHeader title="Orders" />

          {requests.length > 0 && (
            <View className="mt-6 gap-3">
              <Text className="text-h3 text-text-primary">Print requests</Text>
              {requests.map((request) => (
                <View key={request.id} className="gg-card-flush">
                  <RequestRow request={request} />
                </View>
              ))}
            </View>
          )}

          {error ? (
            <View className="mt-8">
              <ErrorState label="Could not load" body={error} onRetry={() => void load()} />
            </View>
          ) : null}

          {loading ? (
            <View className="mt-3 gap-3">
              <Text className="text-body text-text-secondary" accessibilityRole="progressbar">Loading your jobs…</Text>
              <SkeletonOrderList count={3} />
            </View>
          ) : null}

          {!loading && showControls ? (
            <View className="mt-3">
              <OrderFilterBar
                query={query}
                onQueryChange={setQuery}
                filter={filter}
                onFilterChange={setFilter}
                counts={updating ? null : counts}
                sort={sort}
                onSortChange={setSort}
                shown={visible.length}
              />
            </View>
          ) : null}

          {!loading && narrowed && (visible.length || (requestsOnly && orders.length)) ? (
            <View className="mt-6 flex-row items-center justify-between gap-3">
              <Text className="min-w-0 flex-1 text-caption text-text-secondary">
                {requestsOnly
                  ? "Showing requests that need you"
                  : `Showing ${filterLabel(filter).toLowerCase()} · ${visible.length} of ${orders.length}`}
              </Text>
              <Pressable
                onPress={() => {
                  setFilter("all");
                  setQuery("");
                }}
                accessibilityRole="button"
                className="gg-touch justify-center"
              >
                <Text className="text-body font-bold text-text-primary">Show all jobs</Text>
              </Pressable>
            </View>
          ) : null}

          {!loading && needsClientDrawn.length ? (
            <View className="mt-2 gap-3">
              <OrderGroupHeading
                title={updating ? "Previously waiting on you" : "Waiting on you"}
                count={updating ? null : needsClient.length}
                icon="priorities"
              />
              {needsClientDrawn.map((o) => (
                <OrderCard
                  key={o.id}
                  order={o}
                  updating={updating}
                  variant="row"
                  needsAction
                  showReadyExplanation={false}
                  onPress={() => router.push(orderDetailPath(o))}
                />
              ))}
            </View>
          ) : null}

          {!loading && everythingElseDrawn.length ? (
            <View className="mt-4 gap-3">
              <View className="gap-1">
                <OrderGroupHeading
                  title={needsClient.length ? "Other jobs" : "Your jobs"}
                  count={updating ? null : everythingElse.length}
                  icon="folder"
                />
                {everythingElseDrawn.some((o) => !o.expressOrder && readyByDate(o.promiseBy)) ? (
                  <Text className="text-caption text-text-muted">{READY_TIME_EXPLANATION}</Text>
                ) : null}
              </View>
              {everythingElseDrawn.map((o) => (
                <OrderCard
                  key={o.id}
                  order={o}
                  variant="row"
                  needsAction={needsClientNow(o, clock)}
                  showReadyExplanation={false}
                  onPress={() => router.push(orderDetailPath(o))}
                  updating={updating}
                  onReorder={() => void reorder(o)}
                />
              ))}
            </View>
          ) : null}

          {!loading && finishedDrawn.length ? (
            <View className="mt-4 gap-3" testID="orders-finished">
              <OrderGroupHeading title="Finished" count={updating ? null : finishedOrders.length} icon="receipt" />
              {finishedDrawn.map((o) => (
                <OrderCard
                  key={o.id}
                  order={o}
                  variant="row"
                  needsAction={needsClientNow(o, clock)}
                  showReadyExplanation={false}
                  onPress={() => router.push(orderDetailPath(o))}
                  updating={updating}
                  onReorder={() => void reorder(o)}
                />
              ))}
            </View>
          ) : null}

          {/* Nothing matched, but the client does have jobs — so this is a
              dead end in their own list, not an empty account. */}
          {!loading && !error && orders.length > 0 && !visible.length && !requestsOnly ? (
            <View className="mt-8">
              <EmptyState
                title={updating ? "Checking for matching jobs…" : "Nothing to show"}
                body={updating ? "Your filters will update when the latest orders arrive." : emptyResultBody(filter, query)}
                actionLabel="Show all jobs"
                onAction={() => {
                  setFilter("all");
                  setQuery("");
                }}
              />
            </View>
          ) : null}

          {updating && !orders.length ? <Text className="mt-8 text-body text-text-muted">Checking for jobs…</Text> : null}
          {!loading && !updating && !orders.length && !requests.length && !error ? (
            <View className="mt-8">
              <EmptyState
                title="No print jobs yet"
                body="Start with what you are printing. GRIDGO handles the artwork check, the supplier and the delivery from there."
                actionLabel="See what GRIDGO prints"
                onAction={() => router.push("/request/category")}
              />
            </View>
          ) : null}
        </View>
      </KeyboardAwareScrollView>
      {picker && !updating && orders.includes(picker.order) ? <ReorderPicker {...picker} /> : null}
    </TabScreen>
  );
}

function OrderGroupHeading({ title, count, icon }: {
  title: string;
  count: number | null;
  icon: "priorities" | "folder" | "receipt";
}) {
  return (
    <View className="flex-row items-center gap-2" accessible accessibilityRole="header">
      <PrintSticker name={icon} size={28} />
      <Text className="shrink text-h3 font-bold text-text-primary">{title}</Text>
      {count != null ? <Text className="text-body text-text-secondary">{count}</Text> : null}
    </View>
  );
}
