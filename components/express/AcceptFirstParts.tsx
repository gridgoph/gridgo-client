import { Check } from "lucide-react-native";
import { HeaderHeightContext } from "expo-router/react-navigation";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { Platform, ScrollView, Text, TextInput, useWindowDimensions, View } from "react-native";
import { KeyboardAvoidingView, KeyboardEvents, useKeyboardState } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Circle } from "react-native-svg";

import { PrimaryButton as PanelButton } from "@/components/PrimaryButton";
import { ServiceFeeRow } from "@/components/ServiceFeeRow";
import { useThemeColors } from "@/hooks/useTheme";
import { StepLabelMeasurer, useStepLabelFit } from "@/components/express/StepLabelFit";
import { CLOCK_CHECKING, moneyBoxRowsMaxHeight, type MoneyRow } from "@/lib/acceptFirst";
import { KEYBOARD_DISMISS_MODE } from "@/lib/keyboardDismiss";
import { actionBelow, keepInViewOffset, type Span } from "@/lib/panelKeyboard";
import { serverClockKnown } from "@/lib/serverClock";

const STEP_LABELS = ["Files", "Preview", "Printer", "Pay"] as const;

/**
 * Files · Preview · Printer · Pay as four rules, once the request is sent:
 * nothing to tap back to. Done and current rules are yellow; the current
 * label is the one bold word, in ink (12 px amber reads at about 2.2:1).
 * At large text the four labels shrink together until each fits its quarter
 * (`stepLabelScale`), rather than one ending in an ellipsis.
 */
export function SentStepLine({ current }: { current: "printer" | "pay" | "done" }) {
  // "done": every rule yellow and no label singled out — the order is in (83C6494A, 2.4).
  const index = current === "printer" ? 2 : current === "pay" ? 3 : 4;
  const fit = useStepLabelFit(STEP_LABELS);
  const labelClass = (stop: number) =>
    stop === index ? "text-caption font-bold text-text-primary" : "text-caption text-text-muted";
  return (
    <View
      className="flex-row gap-2 border-b border-outline-subtle bg-surface px-4 pb-2.5 pt-1"
      accessible
      accessibilityLabel={index > 3 ? "All 4 steps done" : `Step ${index + 1} of 4: ${STEP_LABELS[index as 0 | 1 | 2 | 3]}`}
    >
      {STEP_LABELS.map((label, stop) => (
        <View
          key={label}
          className="flex-1 gap-1"
          onLayout={stop === 0 ? fit.onRoom : undefined}
        >
          <View className={stop <= index ? "h-1 rounded-pill bg-action-yellow" : "h-1 rounded-pill bg-outline"} />
          <Text className={labelClass(stop)} style={fit.style} numberOfLines={1}>
            {label}
          </Text>
        </View>
      ))}
      <StepLabelMeasurer labels={STEP_LABELS} classFor={(label) => labelClass(STEP_LABELS.indexOf(label as (typeof STEP_LABELS)[number]))} onNatural={fit.onNatural} />
    </View>
  );
}

/** The minute left for the shop, as a draining yellow ring round the clock. */
export function CountdownRing({
  label,
  fraction,
  size = 72,
  spoken,
}: {
  label: string;
  fraction: number;
  size?: number;
  /** Said instead of "<label> left" (a ring that cannot say the time). */
  spoken?: string;
}) {
  const colors = useThemeColors();
  // Without GRIDGO's time the ring holds full and says so; "Checking…" does not fit inside it.
  const checking = label === CLOCK_CHECKING;
  const shown = checking ? "…" : label;
  const said = spoken ?? (checking ? "Checking the time left with GRIDGO" : `${label} left`);
  const stroke = 6;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  return (
    <View
      style={{ width: size, height: size }}
      className="items-center justify-center"
      accessible
      accessibilityRole="timer"
      accessibilityLabel={said}
    >
      <Svg width={size} height={size} style={{ position: "absolute" }}>
        <Circle cx={size / 2} cy={size / 2} r={radius} stroke={colors.outline} strokeWidth={stroke} fill="none" />
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          stroke={colors.actionYellow}
          strokeWidth={stroke}
          fill="none"
          strokeLinecap="round"
          strokeDasharray={`${circumference} ${circumference}`}
          strokeDashoffset={circumference * (1 - fraction)}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </Svg>
      <Text className="text-body-lg font-bold text-text-primary" accessibilityLiveRegion="polite">
        {shown}
      </Text>
    </View>
  );
}

/** How often an expired clock asks its screen to read GRIDGO again, and how many times. */
export const EXPIRED_READ_MS = 3_000;
export const EXPIRED_READS = 10;

/**
 * The chat's countdown (report 14BC3220, P1-R4): the time left, white on a
 * charcoal pill, the same pill as the shop app's (supplier#340). It only draws
 * the server's deadline; at zero it asks the screen to read GRIDGO again (a
 * few times, because GRIDGO closes the window on its own tick), never decides
 * anything. Without GRIDGO's time (a browser) it says "Checking…".
 */
export function CountdownPill({
  until,
  now,
  purpose,
  onExpire,
  testID,
}: {
  until: string;
  now: number;
  /** Said after the time to a screen reader: "left to agree a price". */
  purpose: string;
  onExpire?: () => void;
  testID?: string;
}) {
  const deadline = Date.parse(until);
  const valid = Number.isFinite(deadline);
  // Without GRIDGO's time any figure is the phone's guess, off by however far its
  // clock is: say "Checking…" and let GRIDGO's own status end the window (supplier#340).
  const unsure = valid && !serverClockKnown();
  const label = unsure ? "Checking…" : clockText(valid ? deadline - now : 0);
  // The phone's clock alone never starts the expiry reads; GRIDGO's own polling still runs.
  const expired = valid && !unsure && deadline <= now;
  const latest = useRef(onExpire);
  useEffect(() => {
    latest.current = onExpire;
  }, [onExpire]);
  useEffect(() => {
    if (!expired) return;
    let reads = 1;
    latest.current?.();
    const timer = setInterval(() => {
      if (reads >= EXPIRED_READS) {
        clearInterval(timer);
        return;
      }
      reads += 1;
      latest.current?.();
    }, EXPIRED_READ_MS);
    return () => clearInterval(timer);
  }, [expired, deadline]);
  return (
    <View
      className="h-8 items-center justify-center rounded-pill bg-accent px-3"
      accessible
      accessibilityRole="timer"
      accessibilityLabel={unsure ? "Checking the time left with GRIDGO" : `${label} ${purpose}`}
      testID={testID}
    >
      <Text className="text-body font-bold text-accent-on" style={{ fontVariant: ["tabular-nums"] }} testID={testID ? `${testID}-time` : undefined}>
        {label}
      </Text>
    </View>
  );
}

function clockText(leftMs: number): string {
  const seconds = Math.max(0, Math.ceil(leftMs / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

export type StepState = "done" | "current" | "next";

/** Done, now and next, each with its own mark so the list reads in grayscale. */
export function StepList({ steps }: { steps: { label: string; state: StepState }[] }) {
  const colors = useThemeColors();
  return (
    <View className="gap-3 rounded-card bg-surface-variant px-4 py-3">
      {steps.map((step) => (
        <View key={step.label} className="flex-row items-center gap-3" accessible accessibilityLabel={`${step.label}${step.state === "done" ? ", done" : step.state === "current" ? ", now" : ", next"}`}>
          {step.state === "done" ? (
            <View className="h-6 w-6 items-center justify-center rounded-pill bg-success">
              <Check size={14} color={colors.surface} strokeWidth={3} aria-hidden />
            </View>
          ) : step.state === "current" ? (
            <View className="h-6 w-6 items-center justify-center rounded-pill border-2 border-action-yellow">
              <View className="h-2.5 w-2.5 rounded-pill bg-action-yellow" />
            </View>
          ) : (
            <View className="h-6 w-6 rounded-pill border border-outline" />
          )}
          <Text
            className={
              step.state === "current"
                ? "min-w-0 flex-1 text-body font-bold text-text-primary"
                : step.state === "done"
                  ? "min-w-0 flex-1 text-body text-text-primary"
                  : "min-w-0 flex-1 text-body text-text-muted"
            }
          >
            {step.label}
          </Text>
        </View>
      ))}
    </View>
  );
}

/**
 * Printing, fee, delivery and the total, in one quiet box. A long list (up
 * to 20 agreed extras) scrolls inside the box, not the panel: the total stays
 * in view and the payment controls below it stay on screen (7AF18935, second
 * review).
 */
export function MoneyBox({ rows }: { rows: MoneyRow[] }) {
  const { height } = useWindowDimensions();
  const maxHeight = moneyBoxRowsMaxHeight(height);
  const [overflows, setOverflows] = useState(false);
  const parts = rows.filter((row) => !row.strong);
  const totals = rows.filter((row) => row.strong);
  return (
    <View className="gap-1.5 rounded-card bg-surface-variant px-4 py-3">
      <ScrollView
        testID="money-box-rows"
        style={{ maxHeight, flexGrow: 0 }}
        contentContainerStyle={{ gap: 6 }}
        nestedScrollEnabled
        // Inside the panel's scroll: the fee's info button opens on the first tap with the keyboard up.
        keyboardShouldPersistTaps="handled"
        persistentScrollbar
        showsVerticalScrollIndicator={overflows}
        onContentSizeChange={(_, contentHeight) => setOverflows(contentHeight > maxHeight + 1)}
      >
        {parts.map((row) => <MoneyLine key={row.label} row={row} />)}
      </ScrollView>
      {overflows ? <Text className="text-caption text-text-muted">Scroll the list to see every item.</Text> : null}
      {totals.map((row) => <MoneyLine key={row.label} row={row} />)}
    </View>
  );
}

function MoneyLine({ row }: { row: MoneyRow }) {
  return row.strong ? (
    <View className="mt-1 flex-row items-baseline justify-between gap-3 border-t border-outline pt-2">
      <Text className="text-body-lg font-bold text-text-primary">{row.label}</Text>
      <Text className="text-body-lg font-bold text-text-primary">
        {row.value}
        {row.note ? <Text className="text-caption font-medium text-text-muted">{`  ${row.note}`}</Text> : null}
      </Text>
    </View>
  ) : row.explainer ? (
    <ServiceFeeRow label={row.label} valueText={row.value} rateBps={null} divider={false} compact showInfoIcon />
  ) : (
    <View className="flex-row items-center justify-between gap-3">
      <View className="min-w-0 shrink flex-row items-center gap-1.5">
        <Text className="min-w-0 shrink text-body text-text-secondary" numberOfLines={1}>
          {row.label}
        </Text>
        {row.tag ? (
          <View className="rounded-field bg-surface-high px-1.5 py-0.5">
            <Text className="text-caption font-bold text-text-secondary">{row.tag}</Text>
          </View>
        ) : null}
      </View>
      <Text className="text-body text-text-primary">{row.value}</Text>
    </View>
  );
}

/**
 * The panel's actions (`PrimaryButton`), so the panel can keep the one a field
 * leads to (Send) above the keyboard together with the field.
 */
const PanelActions = createContext<Set<View> | null>(null);
const PanelReveal = createContext<(() => void) | null>(null);

/**
 * Brings the panel's last action into view when `ready` turns true: a receipt
 * was added, the form grew by its reference field, and on a delivery order
 * Send ended up under the screen's edge while the time to pay ran.
 */
export function useRevealAction(ready: boolean) {
  const reveal = useContext(PanelReveal);
  const was = useRef(ready);
  useEffect(() => {
    if (ready && !was.current) reveal?.();
    was.current = ready;
  }, [ready, reveal]);
}

/** A ref that registers its view as one of the enclosing `BottomPanel`'s actions. */
export function usePanelAction() {
  const actions = useContext(PanelActions);
  return useCallback(
    (node: View | null) => {
      if (!node || !actions) return;
      actions.add(node);
      return () => {
        actions.delete(node);
      };
    },
    [actions],
  );
}

/** Where `node` sits in `root`'s content, or null when it cannot be measured. */
function spanIn(node: Measurable, root: View) {
  return new Promise<Span | null>((resolve) => {
    if (typeof node.measureLayout !== "function") return resolve(null);
    node.measureLayout(
      root,
      (_x, top, _width, height) => resolve({ top, bottom: top + height }),
      () => resolve(null),
    );
  });
}

type Measurable = { measureLayout?: View["measureLayout"] };

/**
 * The bottom panel over the map. It is as tall as its content until the screen
 * runs out (larger text, a small phone, an open keyboard), then it scrolls, so
 * its last button can always be reached. The screen above keeps at least 16pt of
 * map (`min-h-4`) for the panel's rounded top to sit on.
 *
 * While a field is being typed in, the panel keeps the field and the action
 * below it (Send) above the keyboard: on first focus, when the keyboard grows
 * (Gboard's suggestion strip), and on refocus after the keyboard was put away.
 */
export function BottomPanel({ children, stage }: { children: ReactNode; /** A change is a new panel: it opens at its top. */ stage?: string }) {
  // These screens own the bottom edge: the last button sits above Android's
  // navigation bar, never under it (prodqa 1206). With the keyboard open the
  // avoiding view already pads by the keyboard's full height, navigation bar
  // included (edge-to-edge), so the inset would only waste a strip above it.
  const insets = useSafeAreaInsets();
  const keyboardOpen = useKeyboardState((state) => state.isVisible);
  // The avoiding view measures itself below the header, so it needs the header's height (#128).
  const headerHeight = useContext(HeaderHeightContext) ?? 0;
  const [actions] = useState(() => new Set<View>());
  const scroll = useRef<ScrollView>(null);
  const content = useRef<View>(null);
  const offset = useRef(0);
  const viewport = useRef(0);
  const contentHeight = useRef(0);
  // The offset the scroll view can really be at. When the keyboard goes and the panel grows,
  // the scroll view pulls its offset back without an onScroll on Android; an offset kept past
  // that made a refocus think Send already showed, and leave it under the keyboard.
  const reachable = useCallback(
    (y: number) => (contentHeight.current > 0 ? Math.min(y, Math.max(0, contentHeight.current - viewport.current)) : y),
    [],
  );
  const keepFieldInView = useCallback(() => {
    // A browser scrolls to its own focused field, and has no soft keyboard.
    if (Platform.OS === "web") return;
    const field = TextInput.State.currentlyFocusedInput() as Measurable | null;
    const root = content.current;
    if (!field || !root) return;
    void Promise.all([spanIn(field, root), ...[...actions].map((action) => spanIn(action, root))]).then(([fieldSpan, ...spans]) => {
      if (!fieldSpan) return;
      const y = keepInViewOffset({ offset: reachable(offset.current), viewport: viewport.current, field: fieldSpan, action: actionBelow(fieldSpan, spans) });
      if (y == null) return;
      offset.current = reachable(y);
      scroll.current?.scrollTo({ y, animated: false });
    });
  }, [actions, reachable]);
  // Asked for before the grown form is laid out; answered on its new height.
  const revealing = useRef(false);
  const reveal = useCallback(() => {
    revealing.current = true;
  }, []);
  const showAction = useCallback(() => {
    const root = content.current;
    if (!root) return;
    void Promise.all([...actions].map((action) => spanIn(action, root))).then((spans) => {
      const last = spans.reduce<Span | null>((low, span) => (span && (!low || span.bottom > low.bottom) ? span : low), null);
      if (!last) return;
      const y = keepInViewOffset({ offset: reachable(offset.current), viewport: viewport.current, field: last });
      if (y == null) return;
      offset.current = reachable(y);
      scroll.current?.scrollTo({ y, animated: false });
    });
  }, [actions, reachable]);
  // After a receipt is sent the form gives way to the review, which kept the form's scroll offset
  // and opened with its heading scrolled away (dev-client-layout-20261218). A new stage starts at
  // the top; the first one is already there.
  const shownStage = useRef(stage);
  useEffect(() => {
    if (shownStage.current === stage) return;
    shownStage.current = stage;
    offset.current = 0;
    scroll.current?.scrollTo({ y: 0, animated: false });
  }, [stage]);
  // The panel's last layout can come before the keyboard has settled; look again once it has.
  // Subscribed once: the order screen re-renders every second and on every keystroke.
  useEffect(() => {
    const shown = KeyboardEvents.addListener("keyboardDidShow", () => keepFieldInView());
    return () => shown.remove();
  }, [keepFieldInView]);
  return (
    <KeyboardAvoidingView behavior="padding" keyboardVerticalOffset={headerHeight} style={{ flexShrink: 1 }}>
      <View
        testID="express-bottom-panel"
        className="-mt-4 shrink bg-surface pt-2"
        style={{ borderTopLeftRadius: 20, borderTopRightRadius: 20, paddingBottom: keyboardOpen ? 8 : Math.max(insets.bottom, 12) }}
      >
        <View className="items-center pb-4">
          <View className="h-1 w-10 rounded-pill bg-outline" />
        </View>
        <ScrollView
          ref={scroll}
          testID="express-bottom-panel-scroll"
          style={{ flexGrow: 0, flexShrink: 1 }}
          alwaysBounceVertical={false}
          persistentScrollbar
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode={KEYBOARD_DISMISS_MODE}
          scrollEventThrottle={16}
          onScroll={(event) => {
            offset.current = event.nativeEvent.contentOffset.y;
          }}
          // The keyboard takes height from the panel: what is typed in, and Send, stay in what is left.
          onContentSizeChange={(_width, height) => {
            contentHeight.current = height;
            offset.current = reachable(offset.current);
            if (!revealing.current) return;
            revealing.current = false;
            // The panel's own height settles in the same pass.
            requestAnimationFrame(showAction);
          }}
          onLayout={(event) => {
            viewport.current = event.nativeEvent.layout.height;
            offset.current = reachable(offset.current);
            keepFieldInView();
          }}
        >
          <PanelActions.Provider value={actions}>
            <PanelReveal.Provider value={reveal}>
              <View ref={content} collapsable={false} className="gap-3 px-4">
                {children}
              </View>
            </PanelReveal.Provider>
          </PanelActions.Provider>
        </ScrollView>
      </View>
    </KeyboardAvoidingView>
  );
}

/** One full-width primary action; yellow is this panel's one call to act. */
export function PrimaryButton({
  label,
  onPress,
  disabled = false,
  busy = false,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  busy?: boolean;
}) {
  const action = usePanelAction();
  return <PanelButton ref={action} label={label} onPress={onPress} busy={busy} disabled={disabled || busy} />;
}

export function TitleMark({ tone, children }: { tone: "success" | "warning" | "plain"; children: ReactNode }) {
  const colors = useThemeColors();
  const fill = tone === "success" ? colors.success : tone === "warning" ? `${colors.warning}33` : colors.surfaceVariant;
  return (
    <View className="h-12 w-12 items-center justify-center rounded-pill" style={{ backgroundColor: fill }}>
      {children}
    </View>
  );
}
