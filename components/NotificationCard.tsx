import { Image } from "expo-image";
import {
  Check,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  PackageCheck,
  SquarePen,
  Star,
  TicketPercent,
  Upload,
  type LucideIcon,
} from "lucide-react-native";
import { useMemo, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from "react-native-reanimated";

import { PrintSticker } from "@/components/PrintSticker";
import { OrderReference } from "@/components/OrderReference";
import { orderReferenceSpoken } from "@/lib/orderReference";
import { OrderStageRail } from "@/components/OrderStageRail";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { useThemeColors } from "@/hooks/useTheme";
import { notificationImageUrl, type Notification } from "@/lib/api";
import {
  presentNotification,
  timelineRows,
  type NotificationCallout,
  type NotificationCalloutIcon,
  type NotificationGroup,
} from "@/lib/notificationPresentation";
import type { OrderStatusTone } from "@/lib/orderState";
import { serviceFeeVisibleToClient } from "@/lib/serviceFee";
import { formatRelativeTime, formatTimelineStamp } from "@/lib/relativeTime";
import {
  markReadOffset,
  marksRead,
  ROW_SPRING,
  SWIPE_ACTIVE_OFFSET_X,
  SWIPE_FAIL_OFFSET_Y,
} from "@/lib/swipeRow";
import { usePlatformSettings } from "@/store/platformSettings";
import { surveyRewardAmount } from "@/lib/promotions";
import { usePromotions } from "@/store/promotions";
import { useSurvey } from "@/store/survey";

/** Timeline point: its size, and its drop to sit on the title's first line. */
const DOT_SIZE = 8;
const DOT_TOP = 6;

const CALLOUT_ICONS = {
  upload: Upload,
  "square-pen": SquarePen,
  "package-check": PackageCheck,
  star: Star,
  ticket: TicketPercent,
} satisfies Record<Exclude<NotificationCalloutIcon, "wallet" | "clock" | "map-pin">, LucideIcon>;

/** Semantic tone → the theme colour it is drawn in. `neutral` carries no signal. */
const TONE_TOKEN = {
  success: "success",
  warning: "warning",
  error: "error",
  info: "info",
  neutral: "textSecondary",
} as const satisfies Record<OrderStatusTone, string>;

type Props = {
  /** One job's rows (or one lone row); the newest speaks for the card. */
  group: NotificationGroup;
  /** The group's read state — its newest row's. */
  read: boolean;
  onOpen: (() => void) | null;
  onMarkRead: () => void;
  /** The one sent-back application notice still asking (`openApplicationNoticeId`). */
  applicationNoticeId?: string | null;
};

/**
 * One job's updates, read top to bottom in the order a client asks about them.
 *
 * Lead with the job and time. Keep the reference at the foot so even a
 * full UUID cannot take space away from the name. Earlier updates stay
 * folded until the customer asks for the timeline.
 *
 * Swiping the row left marks it read — every update in it — which is the
 * legacy gesture. A gesture is never the only way to do a thing here: tapping
 * opens the job, and the row carries an accessibility action for anyone who
 * cannot swipe.
 *
 * The drag runs in react-native-gesture-handler on the UI thread, the same as
 * the basket row (`components/SwipeToRemove.tsx`, which says why a
 * `PanResponder` lost the touch to the list's scroll on iPhone). The physics
 * are `markReadOffset` / `marksRead` in `lib/swipeRow.ts`.
 */
export function NotificationCard({ group, read, onOpen, onMarkRead, applicationNoticeId = null }: Props) {
  const notification = group.latest;
  const earlier = group.items.slice(1);
  const [expanded, setExpanded] = useState(false);
  const colors = useThemeColors();
  const reducedMotion = useReducedMotion();
  const translateX = useSharedValue(0);
  const showServiceFee = usePlatformSettings((state) =>
    serviceFeeVisibleToClient(state.settings),
  );
  // Read, never fetched: the inbox offers the voucher only once this order's
  // survey has said it can earn one.
  const surveyRewardEligible = useSurvey((state) =>
    notification.orderId ? (state.surveys[notification.orderId]?.rewardEligible ?? null) : null,
  );
  const surveyRewardProgram = useSurvey((state) =>
    notification.orderId ? (state.surveys[notification.orderId]?.rewardProgram ?? null) : null,
  );
  const surveyRewardMinor = usePromotions((state) => surveyRewardAmount(state.data));
  const presented = presentNotification(notification, {
    jobRows: group.items,
    showServiceFee,
    applicationNoticeId,
    surveyRewardEligible,
    surveyRewardProgram,
    surveyRewardMinor,
  });
  const picture = notificationImageUrl(notification.imageUrl);
  // A row with no job is GRIDGO speaking, and says so rather than leaving the
  // strip empty beside its time.
  const where =
    presented.stamp ??
    presented.stageLabel?.toUpperCase() ??
    (notification.orderId ? null : "FROM GRIDGO");
  const exact = formatTimelineStamp(notification.at);

  const pan = useMemo(
    () =>
      Gesture.Pan()
        .withTestId("notification-swipe")
        .enabled(!read)
        .activeOffsetX([-SWIPE_ACTIVE_OFFSET_X, SWIPE_ACTIVE_OFFSET_X])
        .failOffsetY([-SWIPE_FAIL_OFFSET_Y, SWIPE_FAIL_OFFSET_Y])
        .onUpdate((event) => {
          "worklet";
          translateX.set(markReadOffset(event.translationX));
        })
        .onEnd(() => {
          "worklet";
          if (marksRead(translateX.get())) runOnJS(onMarkRead)();
        })
        // Released, refused or cancelled, the card always comes home.
        .onFinalize(() => {
          "worklet";
          translateX.set(withSpring(0, ROW_SPRING));
        }),
    [read, onMarkRead, translateX],
  );

  const rowStyle = useAnimatedStyle(() =>
    reducedMotion ? {} : { transform: [{ translateX: translateX.get() }] },
  );

  const spoken = [
    read ? null : "Unread",
    where,
    presented.title,
    presented.body,
    presented.callout
      ? [presented.callout.title, presented.callout.detail].filter(Boolean).join(". ")
      : null,
    presented.jobLine,
    presented.reference ? orderReferenceSpoken(notification.orderId) : null,
    exact,
  ]
    .filter((value): value is string => Boolean(value))
    .map((value) => value.replace(/\.$/, ""))
    .join(". ");

  return (
    <View className="relative">
      {/*
        What the swipe reveals, drawn behind the row so it is already there as
        the card moves rather than appearing after it.
      */}
      {!read ? (
        <View
          className="absolute inset-0 flex-row items-center justify-end rounded-card bg-surface-variant pr-5"
          // aria-hidden hides it from assistive tech on iOS, Android, and web.
          aria-hidden
        >
          <Check size={18} color={colors.textMuted} strokeWidth={2} />
          <Text className="ml-2 text-caption text-text-muted">Mark read</Text>
        </View>
      ) : null}

      <GestureDetector gesture={pan}>
        <Animated.View style={rowStyle}>
          <View
            testID={read ? "notification-card-read" : "notification-card-unread"}
            className="gg-card-flush"
          >
            {/*
              A row with no job behind it is not a disabled button — announcing it
              as one tells a screen-reader user something is broken. It keeps its
              mark-read action and drops the button role entirely.
            */}
            <Pressable
              onPress={onOpen ?? undefined}
              accessibilityRole={onOpen ? "button" : undefined}
              accessibilityLabel={spoken}
              accessibilityHint={onOpen ? presented.hint ?? "Opens this job" : undefined}
              accessibilityActions={read ? undefined : [{ name: "markRead", label: "Mark read" }]}
              onAccessibilityAction={(event) => {
                if (event.nativeEvent.actionName === "markRead") onMarkRead();
              }}
            >
              {({ pressed }) => (
                <>
                  <View className="gap-2.5 p-3.5">
                    <View className="gap-1">
                      <View className="flex-row flex-wrap items-center justify-between gap-x-2 gap-y-1">
                        <View testID="notification-heading" className="max-w-full flex-row items-center gap-2">
                          {!read ? (
                            <View testID="notification-unread-dot" className="h-2 w-2 rounded-pill bg-action-yellow" aria-hidden />
                          ) : null}
                          <Text className={read ? "shrink text-body-lg font-medium text-text-primary" : "shrink text-body-lg font-bold text-text-primary"}>
                            {presented.jobLine || presented.title}
                          </Text>
                        </View>
                        <Text className="text-caption text-text-secondary">{formatRelativeTime(notification.at)}</Text>
                      </View>
                      {where || presented.stageIndex != null ? (
                        <View className="flex-row items-center gap-2">
                          {presented.railKind && presented.stageIndex != null ? (
                            <OrderStageRail
                              currentIndex={presented.stageIndex}
                              kind={presented.railKind}
                              variant="meter"
                            />
                          ) : null}
                          {where ? <Text className="shrink text-caption font-medium text-text-secondary">{where}</Text> : null}
                        </View>
                      ) : null}
                    </View>

                    {presented.jobLine && presented.jobLine !== presented.title ? (
                      <Text className="text-body font-bold text-text-primary">{presented.title}</Text>
                    ) : null}
                    {presented.body && presented.body !== presented.title ? (
                      <Text className="text-body text-text-secondary">{presented.body}</Text>
                    ) : null}

                    {picture ? (
                      <Image
                        testID="notification-picture"
                        source={{ uri: picture }}
                        style={{ width: "100%", height: 144, borderRadius: 12 }}
                        contentFit="cover"
                      />
                    ) : null}

                    {presented.callout ? <Callout callout={presented.callout} /> : null}

                    {presented.reference || onOpen ? (
                      <View testID="notification-job-line" className="flex-row items-center justify-between gap-2">
                        <View className="min-w-0 flex-1">
                          {presented.reference ? <OrderReference id={notification.orderId} wrap /> : null}
                        </View>
                        {onOpen ? <ChevronRight size={18} color={colors.textSecondary} /> : null}
                      </View>
                    ) : null}
                  </View>
                  {pressed ? (
                    <View pointerEvents="none" className="gg-pressed absolute inset-0" />
                  ) : null}
                </>
              )}
            </Pressable>

            {earlier.length ? (
              <EarlierUpdates
                items={earlier}
                jobRows={group.items}
                expanded={expanded}
                onToggle={() => setExpanded((open) => !open)}
              />
            ) : null}
          </View>
        </Animated.View>
      </GestureDetector>
    </View>
  );
}

function Callout({ callout }: { callout: NotificationCallout }) {
  const colors = useThemeColors();
  const color = colors[TONE_TOKEN[callout.tone]];
  const { icon } = callout;
  const symbol = () => {
    if (icon === "wallet" || icon === "clock" || icon === "map-pin") {
      return <PrintSticker name={icon === "map-pin" ? "pin" : icon} size={32} />;
    }
    const Icon = CALLOUT_ICONS[icon];
    return <Icon size={22} color={color} strokeWidth={2} />;
  };

  return (
    <View testID="notification-callout" className="flex-row items-center gap-2.5 rounded-field bg-surface-variant p-2.5">
      <View aria-hidden>{symbol()}</View>
      <View className="min-w-0 flex-1 gap-0.5">
        <Text className="text-body font-bold text-text-primary">{callout.title}</Text>
        {callout.detail ? (
          <Text className="text-caption text-text-secondary">{callout.detail}</Text>
        ) : null}
      </View>
    </View>
  );
}

/**
 * The rest of the job's story, folded under the newest update.
 *
 * A real sequence, so it is drawn as one: a hairline spine through a hollow
 * point per update, newest first. The day is said once as a heading and a
 * time only where it changes, because the API writes several rows in one
 * minute and a stamp on each repeated itself down the list. Titles only — the
 * bodies repeat what the head of the card already says, and the order screen
 * holds the full record. Opening the list is a routine control, so it stays
 * in ink rather than spending the screen's yellow.
 */
function EarlierUpdates({
  items,
  jobRows,
  expanded,
  onToggle,
}: {
  items: Notification[];
  jobRows: Notification[];
  expanded: boolean;
  onToggle: () => void;
}) {
  const colors = useThemeColors();
  const label = expanded
    ? "Hide earlier updates"
    : `Show ${items.length} earlier ${items.length === 1 ? "update" : "updates"}`;
  const Chevron = expanded ? ChevronUp : ChevronDown;
  const rows = expanded ? timelineRows(items, undefined, jobRows) : [];
  // The connector is muted ink, not `outline`: in Dark that is within a shade
  // of the unread card's surface and the line disappeared between the points.
  // It is pinned to each row's edges rather than grown with `flex-1`, which
  // collapses to nothing in a row sized by its text.
  const connector = {
    position: "absolute" as const,
    left: DOT_SIZE / 2 - 0.5,
    width: 1,
    backgroundColor: colors.textMuted,
    opacity: 0.4,
  };
  const firstEntry = rows.findIndex((row) => row.kind === "entry");
  const lastEntry = rows.length - 1 - [...rows].reverse().findIndex((row) => row.kind === "entry");

  return (
    <View className="border-t border-outline-subtle">
      <Pressable
        onPress={onToggle}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ expanded }}
        className="min-h-11 flex-row items-center justify-between gap-3 px-4 py-3"
      >
        {({ pressed }) => (
          <>
            <Text className="flex-1 text-body text-text-secondary">{label}</Text>
            <Chevron size={18} color={colors.textMuted} strokeWidth={2} />
            {pressed ? (
              <View pointerEvents="none" className="gg-pressed absolute inset-0" />
            ) : null}
          </>
        )}
      </Pressable>

      {expanded ? (
        <View className="px-4 pb-4" testID="notification-timeline">
          {rows.map((row, index) => {
            const lineAbove = index > firstEntry;
            const lineBelow = index < lastEntry;

            if (row.kind === "day") {
              return (
                <View key={row.key} className="flex-row gap-3">
                  <View className="w-2" aria-hidden>
                    {lineAbove && lineBelow ? (
                      <View style={[connector, { top: 0, bottom: 0 }]} />
                    ) : null}
                  </View>
                  <Text
                    className={
                      index === 0
                        ? "flex-1 pb-2 text-caption font-medium text-text-muted"
                        : "flex-1 pb-2 pt-1 text-caption font-medium text-text-muted"
                    }
                  >
                    {row.label}
                  </Text>
                </View>
              );
            }

            return (
              <View
                key={row.key}
                className="flex-row gap-3"
                accessible
                accessibilityLabel={`${row.title}, ${row.exact}`}
              >
                <View className="w-2" aria-hidden>
                  {lineAbove ? <View style={[connector, { top: 0, height: DOT_TOP }]} /> : null}
                  <View
                    className="h-2 w-2 rounded-pill border border-text-muted"
                    style={{ marginTop: DOT_TOP }}
                  />
                  {lineBelow ? (
                    <View style={[connector, { top: DOT_TOP + DOT_SIZE, bottom: 0 }]} />
                  ) : null}
                </View>
                <View
                  className={
                    index === lastEntry
                      ? "min-w-0 flex-1 flex-row items-baseline gap-3"
                      : "min-w-0 flex-1 flex-row items-baseline gap-3 pb-3"
                  }
                >
                  <Text className="min-w-0 flex-1 text-body text-text-primary">{row.title}</Text>
                  <Text className="shrink-0 text-caption text-text-muted">{row.time ?? ""}</Text>
                </View>
              </View>
            );
          })}
        </View>
      ) : null}
    </View>
  );
}
