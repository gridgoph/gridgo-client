import { useRouter } from "expo-router";
import { Bell, Check } from "lucide-react-native";
import { useState } from "react";
import { ScrollView, Text, View } from "react-native";

import { Pressable } from "@/components/Pressable";
import { useThemeColors } from "@/hooks/useTheme";
import {
  progressLine,
  progressShare,
  readyByLabel,
  stepDetail,
  stepTitle,
  type Tracker,
  type TrackerStep,
} from "@/lib/orderTracker";

export const TRACKER_CALL_SOON = "Calls come in a later update. Message the shop for now.";

type Props = {
  orderId: string;
  tracker: Tracker;
  /** "12 pages · A4 · B&W · PrintHub Matina · 350 m". */
  productLine: string;
  delivery: boolean;
  /** Express names the shop on Sent; other orders keep GRIDGO as the counter. */
  shop: string | null;
  /** The pickup is handed over with the PIN shown after I'm on my way. */
  pin: boolean;
  /** GRIDGO's message for an order that cannot be paid in cash (`lib/voucherCashBlocked.ts`). */
  cashBlockedMessage?: string | null;
  now: number;
};

/** The headline: when it will be ready, or when it was. */
function headline(tracker: Tracker, now: number): { overline: string; time: string | null } {
  const ready = tracker.steps.find((step) => step.key === "ready");
  const last = tracker.steps.find((step) => step.key === "picked_up" || step.key === "delivered");
  if (tracker.status === "cancelled") return { overline: "CANCELLED", time: null };
  if (last?.status === "done") {
    return { overline: last.key === "delivered" ? "DELIVERED AT" : "PICKED UP AT", time: readyByLabel(last.at, now) };
  }
  if (ready?.status === "done" || ready?.status === "current") return { overline: "READY SINCE", time: readyByLabel(ready.at, now) };
  return { overline: "READY BY ABOUT", time: readyByLabel(tracker.readyBy, now) };
}

/**
 * The live tracker (report 83C6494A, screen 2.8): when it will be ready,
 * then Sent, Accepted, Printing with the press count, Ready and Picked up —
 * each with who did it and when, as GRIDGO recorded it. Every step pushes,
 * so the client is told they need not keep it open. Fits one phone screen.
 */
export function OrderTrackerView({ orderId, tracker, productLine, delivery, shop, pin, cashBlockedMessage = null, now }: Props) {
  const colors = useThemeColors();
  const router = useRouter();
  const [calling, setCalling] = useState(false);
  const top = headline(tracker, now);
  return (
    <View className="flex-1 bg-canvas">
      {/* Scrolls when larger text (or the cash-blocked message) makes it taller than the screen. */}
      <ScrollView style={{ flex: 1, minHeight: 0 }} contentContainerStyle={{ gap: 16, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 12 }}>
        <View className="gap-0.5 rounded-card bg-surface-variant px-4 py-3" accessible accessibilityRole="summary">
          <Text className="text-overline font-medium text-text-secondary">{top.overline}</Text>
          {top.time ? (
            <Text
              className={top.time.length > 9 ? "text-h1 font-bold text-text-primary" : "text-display font-bold text-text-primary"}
              numberOfLines={1}
              testID="tracker-ready-by"
            >
              {top.time}
            </Text>
          ) : null}
          {productLine ? (
            <Text className="text-body text-text-secondary" numberOfLines={2}>
              {productLine}
            </Text>
          ) : null}
        </View>
        {cashBlockedMessage ? (
          <View className="gap-1 rounded-card border border-outline px-4 py-3" accessibilityLiveRegion="polite" testID="tracker-cash-blocked">
            <Text className="text-body-lg font-bold text-text-primary">This order cannot be paid in cash</Text>
            <Text className="text-body text-text-secondary">{cashBlockedMessage}</Text>
          </View>
        ) : null}
        <View>
          {tracker.steps.map((step, index) => (
            <StepRow
              key={step.key}
              step={step}
              title={stepTitle(step, { delivery, shop })}
              detail={stepDetail(step, { pin, now })}
              nextDone={tracker.steps[index + 1]?.status === "done" || tracker.steps[index + 1]?.status === "current"}
              last={index === tracker.steps.length - 1}
            />
          ))}
        </View>
        <View className="flex-row gap-2 rounded-card border border-outline px-4 py-3">
          <Bell size={16} color={colors.brand} strokeWidth={2} aria-hidden />
          <Text className="min-w-0 flex-1 text-body text-text-secondary">
            We notify you at every step. You don&apos;t need to keep this open.
          </Text>
        </View>
      </ScrollView>
      <View className="gap-2 px-4 pb-3 pt-2">
        {calling ? (
          <Text className="text-caption text-text-secondary" accessibilityLiveRegion="polite">
            {TRACKER_CALL_SOON}
          </Text>
        ) : null}
        <View className="flex-row gap-2">
          <Pressable
            onPress={() => router.push({ pathname: "/order/shop-chat", params: { orderId } })}
            accessibilityRole="button"
            className="gg-btn-secondary flex-1"
          >
            <Text className="text-button text-text-primary">Message the shop</Text>
          </Pressable>
          <Pressable onPress={() => setCalling(true)} accessibilityRole="button" className="gg-btn-secondary flex-1">
            <Text className="text-button text-text-primary">Call in app</Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

function StepRow({
  step,
  title,
  detail,
  nextDone,
  last,
}: {
  step: TrackerStep;
  title: string;
  detail: string | null;
  nextDone: boolean;
  last: boolean;
}) {
  const colors = useThemeColors();
  const done = step.status === "done";
  const current = step.status === "current";
  const state = done ? "done" : current ? "now" : step.status === "cancelled" ? "cancelled" : "not yet";
  return (
    <View className="flex-row gap-3" accessible accessibilityLabel={[title, state, detail].filter(Boolean).join(", ")}>
      <View className="w-8 items-center">
        {done ? (
          <View className="h-7 w-7 items-center justify-center rounded-pill bg-success">
            <Check size={15} color={colors.printerMarkInk} strokeWidth={3} aria-hidden />
          </View>
        ) : current ? (
          <View className="h-8 w-8 items-center justify-center rounded-pill" style={{ backgroundColor: `${colors.actionYellow}40` }}>
            <View className="h-6 w-6 items-center justify-center rounded-pill bg-action-yellow">
              <View className="h-2.5 w-2.5 rounded-pill bg-action-yellow-on" />
            </View>
          </View>
        ) : (
          <View className="h-7 w-7 rounded-pill border-2 border-outline" />
        )}
        {last ? null : <View className={done && nextDone ? "w-0.5 flex-1 bg-success" : "w-0.5 flex-1 bg-outline"} />}
      </View>
      <View className={last ? "min-w-0 flex-1 gap-0.5" : "min-w-0 flex-1 gap-0.5 pb-4"}>
        <Text
          className={done || current ? "text-body-lg font-bold text-text-primary" : "text-body-lg font-medium text-text-secondary"}
          testID={`tracker-step-${step.key}`}
        >
          {title}
        </Text>
        {detail ? (
          <Text className="text-body text-text-secondary" testID={`tracker-detail-${step.key}`}>
            {detail}
          </Text>
        ) : null}
        {step.progress && current ? (
          <View className="mt-1.5 gap-1">
            <View className="h-1.5 overflow-hidden rounded-pill bg-outline">
              <View
                className="h-1.5 rounded-pill bg-action-yellow"
                style={{ width: `${Math.round(progressShare(step.progress) * 100)}%` }}
              />
            </View>
            <Text className="text-body text-text-secondary" testID="tracker-progress">
              {progressLine(step.progress)}
            </Text>
          </View>
        ) : null}
      </View>
    </View>
  );
}

