import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { Pressable } from "@/components/Pressable";
import { Redirect, useLocalSearchParams, useRouter } from "expo-router";
import { CarryOver } from "@/components/oneOrder/CarryOver";
import { oneOrderOn } from "@/lib/oneOrder";
import { usePlatformSettings } from "@/store/platformSettings";

import { DeadlineCalendar, DeadlineCalendarSkeleton } from "@/components/DeadlineCalendar";
import { MatchPrepNote } from "@/components/MatchPrepNote";
import { PrimaryButton } from "@/components/PrimaryButton";
import { SameDayOrderByNote } from "@/components/SameDayOrderByNote";
import { Screen } from "@/components/Screen";
import { SecondaryButton } from "@/components/SecondaryButton";
import { TourTarget } from "@/components/TourTarget";
import { findCategory } from "@/lib/productCategories";
import { nextDeadline } from "@/lib/requestStepPrefetch";
import * as api from "@/lib/api";
import {
  basketDates,
  basketMatchContext,
  groupDateLabel,
  groupDateLine,
  SAME_DATE_NOTE,
  type BasketDate,
} from "@/lib/basketGroups";
import { clearMatchPrefetch, prefetchMatch } from "@/lib/matchPrefetch";
import { dateContinueLabel, fulfilmentStepFor } from "@/lib/requestFulfilment";
import { userFacingError } from "@/lib/copy";
import { closedNowLine } from "@/lib/operatingHours";
import { needsDropoffFirst } from "@/hooks/useStartPrintJob";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { useReviewCalendar } from "@/hooks/useReviewCalendar";
import { useTimeReached } from "@/hooks/useTimeReached";
import { useTourScreen } from "@/hooks/useTourScreen";
import { useBasketGroupTarget } from "@/store/basketGroup";
import { useCart } from "@/store/cart";
import { useJobDeadline } from "@/store/jobDeadline";
import { useJobFulfilment, withJobFulfilment } from "@/store/jobFulfilment";
import { useReorderJob } from "@/store/reorderJob";
import { useSeasonWindows } from "@/store/seasonWindows";
import { withJobRanking } from "@/store/orderRanking";
import {
  canStep,
  closeReachedDay,
  daysForShop,
  deadlineFor,
  earliestReadyLine,
  isPossibleDay,
  monthGrid,
  monthName,
  monthKeyOf,
  nextMonthWithADay,
  openMonth,
  openingMonth,
  shiftMonth,
} from "@/lib/deadlineCalendar";

/**
 * Reads one visit may spend by itself on a last order time being reached. One
 * is the ordinary case. Reaching a new time asks again, so this is what stops a
 * phone with a fast clock asking for ever while the queues keep moving the time.
 */
const MAX_CUTOFF_READS = 3;

// A step that throws while drawing shows a way on instead of closing the app.
export { OrderFlowErrorBoundary as ErrorBoundary } from "@/components/OrderFlowErrorBoundary";

/**
 * When the client needs it.
 *
 * The one question worth asking before a shop is chosen, because a date means
 * the same thing at every shop whatever unit it sells in. Quantity cannot come
 * this early for the same reason in reverse: "how many" has no meaning until a
 * listing says what one of them is.
 *
 * It is a filter, not a preference. A shop that cannot finish by this is not
 * offered at all rather than ranked below one that can — "can you make Friday"
 * is not something to weigh against a price, and a marketplace that treats it
 * as one hands over the best shop that happens to miss the date and only admits
 * it at checkout.
 *
 * "No rush" is a real answer and the screen says so, because a client with no
 * deadline should not have to invent one to get past this.
 *
 * Every product keeps its own date (gridgo-client#189): a second product is
 * asked afresh, with the dates already in the order offered first, because the
 * same date from the same shop rides in the same delivery. "Add more from
 * Shop A" is the one exception — that group is one shop on one date, so its
 * date is shown rather than asked.
 *
 * Checkout opens it in `mode=group` to move one group's products to another
 * date (or give them one: a basket in several groups needs a date on every
 * product). That writes the date to those lines and comes back.
 */
export default function WhenScreen() {
  const { category, subcategory, mode } = useLocalSearchParams<{ category?: string; subcategory?: string; mode?: string }>();
  // The one order flow asks for the day on Preview. A basket from before it
  // still moves its groups to another date here.
  const one = usePlatformSettings((s) => oneOrderOn(s.settings));
  if (one && mode !== "group") return category ? <CarryOver carried category={category} subcategory={subcategory} /> : <Redirect href="/request/category" />;
  return <WhenStep />;
}

function WhenStep() {
  const router = useRouter();
  const { subcategory, category, mode, lineIds, label, current } = useLocalSearchParams<{
    subcategory?: string;
    category?: string;
    /** `group`: checkout is moving one group's products to another date. */
    mode?: string;
    /** The group's line ids, comma-separated, in `mode=group`. */
    lineIds?: string;
    /** The group's label, in `mode=group`. */
    label?: string;
    /** The group's date now, in `mode=group`; absent while it has none. */
    current?: string;
  }>();
  const groupMode = mode === "group";
  // Only while the carried job has not yet become a basket line.
  const carriedLine = useReorderJob((state) =>
    state.job?.from === "express" && state.job.lineId == null && state.job.subcategory === subcategory ? state.job.carriedLine ?? null : null,
  );
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const setDeadline = useJobDeadline((state) => state.set);
  const setFulfilment = useJobFulfilment((state) => state.set);
  const cart = useCart((state) => state.cart);
  const dropoff = cart?.defaultDropoff ?? null;
  /*
    "Add more from Shop A": that group is one shop on one date, so the new
    product joins it on that date. Choosing another date lets go of the group
    — it becomes a product of its own, matched against every shop.
  */
  const targetGroupId = useBasketGroupTarget((state) => state.groupId);
  const targetLabel = useBasketGroupTarget((state) => state.label);
  const targetDeadline = useBasketGroupTarget((state) => state.deadline);
  const locked = !groupMode && targetGroupId != null;
  /** Dates other products in this order already have, soonest first. */
  const inOrder = useMemo(() => {
    const dates = basketDates(cart);
    // Moving a group: its own date is not "another" date to move it to.
    if (!groupMode || !cart) return dates;
    const own = new Set((lineIds ?? "").split(",").filter(Boolean));
    const others = cart.lines.filter((line) => !own.has(line.id));
    return basketDates({ ...cart, lines: others });
  }, [cart, groupMode, lineIds]);

  /** Moving a group: when its own shop can have these items ready, from the basket. */
  const shopTimes = useMemo(() => {
    if (!groupMode) return null;
    const own = (lineIds ?? "").split(",").filter(Boolean);
    return cart?.groups?.find((group) => own.length > 0 && own.every((id) => group.lineIds.includes(id)))?.scheduling ?? null;
  }, [cart, groupMode, lineIds]);

  const [picked, setPicked] = useState<string | null>(null);
  const scroll = useRef<ScrollView>(null);
  const viewport = useRef({ height: 0, y: 0, monthTop: 0 });
  const reduced = useReducedMotion();
  const revealFeedback = useCallback((bottom: number) => {
    const { height, y, monthTop } = viewport.current;
    // The footer is outside the scroll view. Its safe area and button heights
    // are already accounted for by the measured viewport.
    const target = monthTop + bottom + 8 - height;
    if (height && target > y) scroll.current?.scrollTo({ y: target, animated: !reduced });
  }, [reduced]);
  // Season windows shade the month as a heads-up. They never decide which
  // days can be picked — that is `availability` alone.
  const seasons = useSeasonWindows((state) => state.seasons.windows);
  const loadSeasons = useSeasonWindows((state) => state.load);
  useEffect(() => {
    void loadSeasons();
  }, [loadSeasons]);
  useTourScreen("when");
  // Review hours and the cutoff, for the header and a too-late today.
  const { reviewHours, cutoffMinute } = useReviewCalendar();
  const [answeredDays, setAnsweredDays] = useState<api.DeadlineDay[] | null>(null);
  const [anyEarliest, setEarliest] = useState<string | null>(null);
  const [operatingStatus, setOperatingStatus] = useState<api.OperatingStatus | null>(null);
  const [availabilityFailed, setAvailabilityFailed] = useState(false);
  const [sameDayOrderBy, setSameDayOrderBy] = useState<api.SameDayOrderBy | null>(null);
  // Bumped to read availability again: today's last order time reached, or
  // Try again after a read failed. This screen has no other reason to re-read.
  const [availabilityRead, setAvailabilityRead] = useState(0);
  /*
    An answer that says today is open stops being true at its own `at`, whether
    the clock crossed it here or the answer was already late when it landed. So
    today shuts now and stays shut however the read below goes.
  */
  const lastOrderAt = sameDayOrderBy?.passed === false ? sameDayOrderBy.at : null;
  const cutoffReached = useTimeReached(lastOrderAt);
  const availability = useMemo(() => {
    const days = answeredDays && cutoffReached && lastOrderAt ? closeReachedDay(answeredDays, lastOrderAt) : answeredDays;
    return days && daysForShop(days, shopTimes);
  }, [answeredDays, cutoffReached, lastOrderAt, shopTimes]);
  const earliest = shopTimes?.earliestReadyBy ?? anyEarliest;
  const cutoffReads = useRef(0);
  useEffect(() => {
    if (!cutoffReached || cutoffReads.current >= MAX_CUTOFF_READS) return;
    cutoffReads.current += 1;
    setAvailabilityRead((read) => read + 1);
  }, [cutoffReached, lastOrderAt]);
  const readAgain = () => {
    setAvailabilityFailed(false);
    setAvailabilityRead((read) => read + 1);
  };
  const [month, setMonth] = useState(() => new Date());
  // Opened on a month that has something in it. A job whose soonest date is
  // next month otherwise opens on a page of struck days, which reads as
  // "GRIDGO cannot print this" rather than "not this month".
  const [monthPinned, setMonthPinned] = useState(false);

  /*
    Which days GRIDGO could actually make. Asked of the platform because the
    queues behind the answer are the shops' own, and asked once for the whole
    month rather than per tap.

    A failure is not a dead end: the screen falls back to letting any future
    day be chosen, and the match is still the thing that decides. Better a
    client picks a date GRIDGO then cannot make than cannot pick at all.
  */
  useEffect(() => {
    if (!subcategory || locked) return;
    let alive = true;
    nextDeadline.take(subcategory, () => api.deadlineDays(subcategory))
      .then((answer) => {
        if (!alive) return;
        setAnsweredDays(answer.days);
        setEarliest(answer.earliest);
        setOperatingStatus(answer.operatingStatus ?? null);
        setSameDayOrderBy(answer.sameDayOrderBy ?? null);
        setAvailabilityFailed(false);
        if (!monthPinned) setMonth(openingMonth(daysForShop(answer.days, shopTimes), new Date()));
      })
      .catch(() => {
        if (alive) setAvailabilityFailed(true);
      });
    return () => {
      alive = false;
    };
    // `monthPinned` is deliberately absent: it decides what to do with an
    // answer, not whether to ask for one, and including it would re-fetch
    // availability every time the client turned a page.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subcategory, locked, availabilityRead]);

  // Built per month rather than once, because the calendar draws the month
  // either side of this one as well: a drag has to reveal a real neighbour,
  // not slide the current month out to nothing.
  const daysFor = useCallback(
    (which: Date) =>
      monthGrid({
        month: which,
        // With no answer yet, every future day is offered rather than none:
        // an empty month reads as "GRIDGO cannot print this at all".
        availability: availability ?? openMonth(which),
        now: new Date(),
        seasons,
      }),
    [availability, seasons],
  );

  // Stable, so the calendar's day cells can skip re-rendering. An arrow made
  // in the render is a new function every time and defeats their memo, which
  // is what put a hundred and twenty-six cells through React on every swipe.
  // A month the client chose stays chosen: a late answer must not yank the
  // page out from under them.
  const stepMonth = useCallback((step: number) => {
    setMonthPinned(true);
    setMonth((current) => shiftMonth(current, step));
  }, []);

  const selectDay = useCallback((day: { dayKey: string; selectable: boolean }) => {
    if (day.selectable) setPicked(day.dayKey);
  }, []);

  const jumpTo = useMemo(
    () => nextMonthWithADay(month, availability ?? [], new Date()),
    [month, availability],
  );

  const thing = useMemo(() => {
    const found = findCategory(api.productCategoriesNow(), category ?? "")?.subcategories.find(
      (entry) => entry.code === subcategory,
    );
    if (subcategory === "document_printing") return "documents";
    return found ? inSentence(found.name) : "this";
  }, [category, subcategory]);

  /** A day the availability answer allows; any day while there is no answer. */
  const pickable = (dayKey: string) =>
    !availability || availability.some((entry) => entry.day === dayKey && isPossibleDay(entry));

  // A day picked a moment ago can be gone from the days now on offer, and the
  // button must not carry on with a date the calendar no longer offers.
  const chosen = picked && pickable(picked) ? picked : null;

  /** A date already in the order: chosen, and its month brought into view. */
  const pickInOrder = (entry: BasketDate) => {
    setPicked(entry.dayKey);
    setMonthPinned(true);
    setMonth(new Date(`${entry.dayKey}T12:00:00`));
  };

  /**
   * Move a checkout group's products to the chosen date, one line at a time.
   * GRIDGO rechecks each against it; every answer is the basket as it now
   * stands, so a refusal halfway leaves the phone showing what really moved.
   */
  const moveGroup = async (by: string) => {
    const ids = (lineIds ?? "").split(",").filter(Boolean);
    const { run, adopt } = useCart.getState();
    setSaving(true);
    setSaveError(null);
    try {
      for (const lineId of ids) adopt(await run((cartId) => api.updateCartLine(cartId, lineId, { deadline: by })));
      router.back();
    } catch (e) {
      setSaveError(userFacingError(e, "GRIDGO could not move these items to that date. Try again."));
    } finally {
      setSaving(false);
    }
  };

  const confirm = () => {
    if (!chosen || saving) return;
    if (groupMode) {
      void moveGroup(deadlineFor(chosen));
      return;
    }
    go(deadlineFor(chosen));
  };

  const go = (by: string | null) => {
    setDeadline(by);
    const params = { subcategory: subcategory ?? "", category: category ?? "" };
    // Delivery or pick-up comes next (#158), unless the basket has already
    // settled it: a job joining a basket travels the way that basket does.
    const step = fulfilmentStepFor(useCart.getState().cart);
    if (step === "ask") {
      router.push({ pathname: "/request/fulfilment", params });
      return;
    }
    setFulfilment(step === "locked" ? (useCart.getState().cart?.requestFulfillment ?? null) : null);
    // The match on the usual order starts now, while the client confirms or
    // re-ranks it on the next step: confirming or skipping — the common case —
    // then finds the answer already waiting. A re-rank asks again.
    if (!needsDropoffFirst(dropoff) && subcategory) {
      prefetchMatch(
        withJobRanking(
          withJobFulfilment(
            {
              subcategoryCode: subcategory,
              ...basketMatchContext(useCart.getState().cart, by, useBasketGroupTarget.getState().groupId),
            },
            dropoff,
          ),
        ),
      );
    }
    router.push({ pathname: "/request/rank", params });
  };

  if (locked) {
    return (
      <GroupDate
        thing={thing}
        label={targetLabel ?? "this shop"}
        deadline={targetDeadline}
        onContinue={() => go(targetDeadline)}
        continueLabel={dateContinueLabel(cart)}
        onChange={() => {
          clearMatchPrefetch();
          useBasketGroupTarget.getState().clear();
        }}
      />
    );
  }

  return (
    <Screen edges={["bottom"]}>
      {/*
        The month scrolls and the two actions do not. On a short phone six rows
        of days plus a legend runs past the fold, and a client who has to
        scroll to reach the control that finishes the screen will scroll back
        up to check the date and lose the button again.
      */}
      <ScrollView
        ref={scroll}
        onLayout={(event) => { viewport.current.height = event.nativeEvent.layout.height; }}
        onScroll={(event) => { viewport.current.y = event.nativeEvent.contentOffset.y; }}
        scrollEventThrottle={32}
        className="gg-screen flex-1"
        contentContainerClassName="gg-page pb-4 pt-2"
        overScrollMode="never"
        showsVerticalScrollIndicator={false}
      >
        {groupMode ? null : <MatchPrepNote current="date" />}
        <Text className="text-h2 text-text-primary">
          {groupMode ? `New date for ${label ?? "these items"}` : `When do you need ${thing}?`}
        </Text>
        {/* "Order the regular way" left Express: say what came along and what is asked again. */}
        {carriedLine && !groupMode ? (
          <Text testID="carried-from-express" className="mt-1 text-body text-text-secondary">
            {carriedLine}
          </Text>
        ) : null}
        {groupMode ? (
          <Text className="mt-1 text-body text-text-secondary">
            {current ? `${groupDateLine(current)} now. ` : ""}Every item in this group moves to the
            date you pick, and GRIDGO checks the shop can still make it.
          </Text>
        ) : null}
        {/*
          One line, not three. The calendar shows the rule — a day nobody can
          make sits quiet, like the past — so the header says only when this
          can first be ready, to the minute, and when GRIDGO reviews artwork
          (gridgo-api#292).
        */}
        {availability && !availabilityFailed && !cutoffReached ? (
          <Text className="mt-1 text-body text-text-secondary">
            {earliestReadyLine(earliest, reviewHours)}
          </Text>
        ) : null}
        {availability && sameDayOrderBy ? (
          <SameDayOrderByNote orderBy={sameDayOrderBy} days={availability} />
        ) : null}
        {/*
          Why the earliest is later than a client expects at 9 PM: nothing is
          reviewed until GRIDGO opens, and every date here already counts it
          (gridgo-api#203).
        */}
        {availability && !availabilityFailed && closedNowLine(operatingStatus) ? (
          <Text className="mt-1 text-caption text-text-secondary">{closedNowLine(operatingStatus)}</Text>
        ) : null}

        {inOrder.length > 0 ? (
          <DatesInOrder dates={inOrder} chosen={chosen} pickable={pickable} onPick={pickInOrder} />
        ) : null}

        {availabilityFailed ? (
          <View className="gg-panel mt-4 flex-row items-center justify-between gap-3 p-3">
            <Text className="min-w-0 flex-1 text-body text-text-secondary" accessibilityLiveRegion="polite">
              We could not check which dates are possible. We’ll check again when matching.
            </Text>
            <Pressable
              onPress={readAgain}
              accessibilityRole="button"
              className="gg-touch items-center justify-center"
              style={({ pressed }) => (pressed ? { opacity: 0.7 } : undefined)}
            >
              <Text className="text-body font-medium text-text-primary">Try again</Text>
            </Pressable>
          </View>
        ) : null}

        <TourTarget step="when" className="mt-3" onLayout={(y) => { viewport.current.monthTop = y; }}>
          {/*
            Held until GRIDGO answers. Painting an optimistic month and then
            repainting most of it unavailable a moment later is a flicker on
            open, and again on every swipe past what has been answered for.
          */}
          {availability || availabilityFailed || !subcategory ? (
          <DeadlineCalendar
            daysFor={daysFor}
            proposal={!availability}
            month={month}
            selectedDayKey={chosen}
            onSelectDay={selectDay}
            onFeedbackLayout={revealFeedback}
            onStepMonth={stepMonth}
            canStepBack={canStep(month, -1, availability ?? [], new Date())}
            canStepForward={canStep(month, 1, availability ?? [], new Date())}
            seasons={seasons}
            earliest={availability && !cutoffReached ? earliest : null}
            cutoffMinute={cutoffMinute}
          />
          ) : (
            <DeadlineCalendarSkeleton />
          )}
        </TourTarget>

        {/*
          A month with nothing in it is honest but unhelpful on its own: it
          says "not these days" without saying where to look. This is what the
          captain's screenshot was actually showing — a page of unavailable
          days with no clue that moving forward would help.
        */}
        {jumpTo ? (
          <Pressable
            onPress={() => {
              setMonthPinned(true);
              setMonth(jumpTo);
            }}
            accessibilityRole="button"
            accessibilityLabel={`Go to ${monthName(jumpTo)}`}
            className="gg-panel mt-4 flex-row items-center justify-between gap-3 p-3"
            style={({ pressed }) => (pressed ? { opacity: 0.7 } : undefined)}
          >
            <Text className="min-w-0 flex-1 text-body text-text-secondary">
              Nothing this month. The soonest is in {monthName(jumpTo)}.
            </Text>
            <Text className="text-body font-medium text-text-primary">Go there</Text>
          </Pressable>
        ) : null}
      </ScrollView>

      <View className="gg-page gap-3 pb-2 pt-2">
          {chosen && (!availability || chosen.slice(0, 7) !== monthKeyOf(month)) ? (
            <Text className="text-center text-body text-text-secondary" accessibilityLiveRegion="polite">
              Selected · {groupDateLabel(deadlineFor(chosen))}
            </Text>
          ) : null}
          <PrimaryButton
            label={saving ? "Saving the date…" : chosen ? (groupMode ? "Use this date" : dateContinueLabel(cart)) : "Pick a date"}
            onPress={confirm}
            disabled={!chosen || saving}
          />
          {saveError ? (
            <Text className="text-center text-caption text-error" accessibilityLiveRegion="polite">
              {saveError}
            </Text>
          ) : null}
          {/*
            A second, quieter way through. A client with no deadline should not
            have to invent one, and inventing one would filter out shops that
            could have done the job.
          */}
          {groupMode ? null : (
            <SecondaryButton label="No rush · skip date" onPress={() => go(null)} />
          )}
      </View>
    </Screen>
  );
}

/** "Blueprint & CAD Plotting" mid-sentence: lower case, but CAD stays CAD. */
function inSentence(name: string): string {
  return name
    .split(" ")
    .map((word) => (word.length > 1 && word === word.toUpperCase() ? word : word.toLowerCase()))
    .join(" ");
}

/**
 * The dates other products in this order already have, as one-tap choices.
 *
 * Every product keeps its own date, so nothing here is forced — but the same
 * date from the same shop is one delivery, so a client lining things up for
 * one day should not have to find it on the calendar again. A day this product
 * cannot make is shown and said, not hidden: "why is my date missing" is a
 * worse question than "why can't this one make it".
 */
function DatesInOrder({
  dates,
  chosen,
  pickable,
  onPick,
}: {
  dates: BasketDate[];
  chosen: string | null;
  pickable: (dayKey: string) => boolean;
  onPick: (entry: BasketDate) => void;
}) {
  return (
    <View className="mt-4 gap-2" testID="dates-in-order">
      <Text className="text-overline text-text-muted">ALREADY IN YOUR ORDER</Text>
      <View className="flex-row flex-wrap gap-2">
        {dates.map((entry) => {
          const can = pickable(entry.dayKey);
          const selected = chosen === entry.dayKey;
          const items = entry.itemCount === 1 ? "1 item" : `${entry.itemCount} items`;
          return (
            <Pressable
              key={entry.dayKey}
              onPress={() => onPick(entry)}
              disabled={!can}
              accessibilityRole="button"
              accessibilityState={{ selected, disabled: !can }}
              accessibilityLabel={
                can
                  ? `${entry.label}, ${items} already on this date`
                  : `${entry.label}, ${items} already on this date. Not possible for this item.`
              }
              className={
                selected
                  ? "gg-touch rounded-field border border-accent bg-accent px-3 py-2"
                  : can
                    ? "gg-touch rounded-field border border-outline bg-surface px-3 py-2"
                    : "gg-touch gg-disabled rounded-field border border-outline-subtle bg-surface-variant px-3 py-2"
              }
              style={({ pressed }) => (pressed && can ? { opacity: 0.8 } : undefined)}
            >
              <Text className={selected ? "text-body font-medium text-accent-on" : "text-body font-medium text-text-primary"}>
                {entry.label}
              </Text>
              <Text className={selected ? "text-caption text-accent-on" : "text-caption text-text-muted"}>
                {can ? items : "Not possible for this"}
              </Text>
            </Pressable>
          );
        })}
      </View>
      <Text className="text-caption text-text-muted">{SAME_DATE_NOTE}</Text>
    </View>
  );
}

/**
 * "Add more from Shop A": the group is one shop on one date, so its date is
 * shown, not asked. Another date is a different delivery, which is what the
 * second button says.
 */
function GroupDate({
  thing,
  label,
  deadline,
  onContinue,
  continueLabel,
  onChange,
}: {
  thing: string;
  label: string;
  deadline: string | null;
  onContinue: () => void;
  continueLabel: string;
  onChange: () => void;
}) {
  const day = deadline ? groupDateLabel(deadline) : null;
  return (
    <Screen edges={["bottom"]}>
      <View className="gg-screen gg-page flex-1 pt-2">
        <Text className="text-h2 text-text-primary">When do you need your {thing}?</Text>
        <Text className="mt-1 text-body text-text-secondary">
          It joins {label}, so it comes on {label}&apos;s date, in the same delivery.
        </Text>
        <View
          className="gg-card mt-6 gap-1"
          accessible
          accessibilityLabel={`${label}'s date: ${day ?? "no set date"}. No extra delivery fee.`}
        >
          <Text className="text-overline text-text-muted">{label.toUpperCase()}&apos;S DATE</Text>
          <Text className="text-h3 text-text-primary">{day ?? "No set date"}</Text>
          <Text className="text-caption text-text-muted">
            Same shop, same date: no extra delivery fee.
          </Text>
        </View>
      </View>
      <View className="gg-page gap-3 pb-2 pt-2">
        <PrimaryButton label={continueLabel} onPress={onContinue} />
        <SecondaryButton label="Pick a different date" onPress={onChange} />
      </View>
    </Screen>
  );
}
