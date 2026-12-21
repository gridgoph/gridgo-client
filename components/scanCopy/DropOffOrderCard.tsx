import { useRouter } from "expo-router";
import { useState } from "react";
import { Linking, ScrollView, Text, View } from "react-native";

import { Pressable } from "@/components/Pressable";
import { PrimaryButton } from "@/components/PrimaryButton";
import { SecondaryButton } from "@/components/SecondaryButton";
import * as api from "@/lib/api";
import { userFacingError } from "@/lib/copy";
import { directionsUrl } from "@/lib/expressOrder";
import {
  dropOffPaidSubtitle,
  dropOffStepSubtitle,
  dropOffSteps,
} from "@/lib/scanCopy";
import { shopChatOf, shopChatRoute } from "@/lib/shopChat";

function directionsHref(point: api.OrderPoint | null, address: string): string | null {
  if (point && Number.isFinite(point.lat) && Number.isFinite(point.lng)) {
    return directionsUrl(point);
  }
  const query = address.trim();
  if (!query) return null;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}

function dropOffCodeEyebrow(order: api.Order): string {
  const sc = order.scanCopy;
  if (!sc) return "DROP-OFF";
  if (order.state === "cancelled" || sc.status === "cancelled") return "ORDER CANCELLED";
  if (sc.originalReturned || sc.status === "completed") return "ORDER COMPLETE";
  if (sc.readyAt || sc.status === "ready") {
    return order.fulfillmentMode === "delivery" ? "READY FOR DELIVERY" : "READY FOR PICKUP";
  }
  if (sc.originalReceivedAt || sc.status === "scanning_and_printing") return "ORIGINAL AT SHOP";
  if (sc.dropOffCode) return "PAID · BRING YOUR ORIGINAL";
  return "CHECKING YOUR PAYMENT";
}

function dropOffCodeCaption(order: api.Order): string {
  const sc = order.scanCopy;
  if (!sc) return "";
  if (order.state === "cancelled" || sc.status === "cancelled") {
    return "This order was cancelled. Your refund is being processed.";
  }
  if (sc.originalReturned || sc.status === "completed") return "Original returned to you";
  if (sc.originalReceivedAt) return "Original received at the counter";
  if (sc.dropOffCode) return "Show this drop-off code at the counter";
  return "Your 4-digit drop-off code appears here once GRIDGO confirms your payment.";
}

function CorrectionCard({
  order,
  correction,
  onReload,
  onFullDetails,
}: {
  order: api.Order;
  correction: api.ScanCopyCorrection;
  onReload: () => void;
  onFullDetails: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const respond = async (decision: "approve" | "decline") => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await api.respondScanCopyCorrection(order.id, {
        correctionId: correction.id,
        decision,
      });
      onReload();
    } catch (failure) {
      setError(userFacingError(failure, "Could not send your response. Try again."));
    } finally {
      setBusy(false);
    }
  };

  if (correction.status === "awaiting_topup") {
    return (
      <View
        testID="scan-copy-correction-topup"
        className="gap-3 rounded-card border border-action-yellow bg-action-yellow-wash p-4"
      >
        <View className="gap-1">
          <Text className="text-body-lg font-bold text-text-primary">Pay the price difference</Text>
          <Text className="text-body text-text-secondary">
            Approved: {correction.toSizeLabel}, {correction.toSheets} {correction.toSheets === 1 ? "sheet" : "sheets"}. Pay{" "}
            {api.formatPhp(Math.abs(correction.differenceMinor))} so scanning can start.
          </Text>
        </View>
        <PrimaryButton label="Open payment details" onPress={onFullDetails} />
      </View>
    );
  }

  if (correction.status !== "pending_client") return null;

  const diffLine =
    correction.direction === "increase"
      ? `Pay ${api.formatPhp(Math.abs(correction.differenceMinor))} more before scanning starts.`
      : correction.direction === "decrease"
        ? `You get ${api.formatPhp(Math.abs(correction.differenceMinor))} back.`
        : "No price change.";

  return (
    <View
      testID="scan-copy-correction-card"
      className="gap-3 rounded-card border border-action-yellow bg-action-yellow-wash p-4"
      accessibilityLiveRegion="polite"
    >
      <View className="gap-1">
        <Text className="text-body-lg font-bold text-text-primary">Shop updated your original</Text>
        <Text className="text-body text-text-secondary">
          {correction.fromSizeLabel}, {correction.fromSheets} {correction.fromSheets === 1 ? "sheet" : "sheets"} →{" "}
          {correction.toSizeLabel}, {correction.toSheets} {correction.toSheets === 1 ? "sheet" : "sheets"}
        </Text>
        <Text className="text-body font-bold text-text-primary">
          New total: {api.formatPhp(correction.newTotalMinor)} · {diffLine}
        </Text>
        {correction.reason ? (
          <Text className="text-caption text-text-secondary">Shop note: {correction.reason}</Text>
        ) : null}
      </View>
      {error ? (
        <Text className="text-caption text-error" accessibilityRole="alert">
          {error}
        </Text>
      ) : null}
      <View className="flex-row gap-2">
        <View className="flex-1">
          <PrimaryButton
            label={busy ? "Saving…" : "Approve"}
            disabled={busy}
            onPress={() => void respond("approve")}
          />
        </View>
        <View className="flex-1">
          <SecondaryButton
            label="Decline"
            disabled={busy}
            onPress={() => void respond("decline")}
          />
        </View>
      </View>
    </View>
  );
}

/**
 * Drop-off order card after paying for a paper-original Scan and copy order:
 * 1. 4-digit drop-off code (4 bright yellow digit boxes)
 * 2. Shop card (name, address · hours, Directions, Message shop)
 * 3. 5-step progress card (Paid, Drop off your original, Scanning and printing,
 *    Ready for pickup / delivery, Original returned to you)
 */
export function DropOffOrderCard({
  order,
  onReload,
  onFullDetails,
}: {
  order: api.Order;
  onReload: () => void;
  onFullDetails: () => void;
}) {
  const router = useRouter();
  const sc = order.scanCopy;
  if (!sc) return null;

  const digits = sc.dropOffCode && /^\d{4}$/.test(sc.dropOffCode) ? sc.dropOffCode.split("") : null;
  const shopName = sc.shop?.name || order.shopName || "Print shop";
  const shopAddress = sc.shop?.address || order.pickup?.label || order.address || "";
  const hoursLabel = sc.shop?.hoursLabel || (sc.shop?.openUntil ? `Open until ${sc.shop.openUntil}` : null);
  const shopDetailLine = [shopAddress, hoursLabel].filter(Boolean).join(" · ");
  const shopPoint = sc.shop?.location ?? order.pickup ?? null;
  const mapUrl = directionsHref(shopPoint, shopAddress);
  const chatSummary = shopChatOf(order);
  const openShopMessage = () => {
    if (chatSummary && chatSummary.status !== "unavailable") {
      router.push(shopChatRoute(order.id));
    } else {
      router.push("/chat");
    }
  };

  const steps = dropOffSteps(order);
  const paidSubtitle = dropOffPaidSubtitle(order);
  const dropOffSubtitle = dropOffStepSubtitle(order);

  return (
    <ScrollView
      className="gg-screen flex-1"
      contentContainerClassName="gg-page gap-4 pb-8 pt-4"
      showsVerticalScrollIndicator={false}
    >
      {/* Card 1: 4-digit drop-off code */}
      <View testID="dropoff-code-card" className="gg-card items-center gap-4 py-6">
        <Text className="text-center text-overline text-text-muted">{dropOffCodeEyebrow(order)}</Text>
        {digits ? (
          <View
            testID="dropoff-code-digits"
            accessible
            accessibilityLabel={`Drop-off code ${digits.join(" ")}`}
            className="flex-row items-center justify-center gap-3"
          >
            {digits.map((digit, index) => (
              <View
                key={`${index}-${digit}`}
                className="h-16 w-14 items-center justify-center rounded-field bg-action-yellow"
              >
                <Text className="text-display font-bold text-action-yellow-on">{digit}</Text>
              </View>
            ))}
          </View>
        ) : null}
        <Text className="text-center text-caption text-text-secondary">{dropOffCodeCaption(order)}</Text>
      </View>

      {/* Optional counter size/sheet correction approval */}
      {sc.pendingCorrection ? (
        <CorrectionCard
          order={order}
          correction={sc.pendingCorrection}
          onReload={onReload}
          onFullDetails={onFullDetails}
        />
      ) : null}

      {/* Card 2: Shop details + Directions + Message shop */}
      <View testID="dropoff-shop-card" className="gg-card gap-3.5">
        <View className="gap-1">
          <Text className="text-h3 font-bold text-text-primary">{shopName}</Text>
          {shopDetailLine ? (
            <Text className="text-body text-text-secondary">{shopDetailLine}</Text>
          ) : null}
        </View>
        <View className="flex-row gap-2.5">
          <Pressable
            testID="dropoff-directions-button"
            onPress={() => {
              if (mapUrl) void Linking.openURL(mapUrl);
            }}
            disabled={!mapUrl}
            accessibilityRole="link"
            accessibilityLabel={`Directions to ${shopName}`}
            className={mapUrl ? "gg-btn-primary flex-1" : "gg-btn-primary gg-disabled flex-1"}
          >
            <Text className="text-button text-action-yellow-on">Directions</Text>
          </Pressable>
          <Pressable
            testID="dropoff-message-button"
            onPress={openShopMessage}
            accessibilityRole="button"
            accessibilityLabel={`Message ${shopName}`}
            className="gg-btn-secondary flex-1"
          >
            <Text className="text-button text-text-primary">Message shop</Text>
          </Pressable>
        </View>
      </View>

      {/* Card 3: 5-step progress card */}
      <View testID="dropoff-steps-card" className="gg-card">
        {steps.map((step, index) => {
          const done = step.state === "done";
          const current = step.state === "current";
          const isLast = index === steps.length - 1;
          const subtitle =
            step.key === "paid" && paidSubtitle
              ? paidSubtitle
              : step.key === "dropoff" && dropOffSubtitle
                ? dropOffSubtitle
                : step.key === "returned" && order.fulfillmentMode === "delivery" && !sc.originalReturned
                  ? "Returned in the same package"
                  : null;

          return (
            <View
              key={step.key}
              testID={`dropoff-step-${step.key}`}
              className="flex-row items-stretch gap-3"
              accessible
              accessibilityLabel={`${step.label}${subtitle ? `. ${subtitle}` : ""}`}
            >
              <View className="w-4 items-center">
                <View className="pt-1">
                  <View
                    className={
                      done
                        ? "h-3.5 w-3.5 rounded-pill bg-action-yellow"
                        : current
                          ? "h-3.5 w-3.5 rounded-pill border-2 border-action-yellow bg-surface"
                          : "h-3.5 w-3.5 rounded-pill border-2 border-outline bg-surface"
                    }
                  />
                </View>
                {isLast ? null : (
                  <View
                    className={
                      done
                        ? "my-1 w-0.5 flex-1 bg-action-yellow"
                        : "my-1 w-0.5 flex-1 bg-outline"
                    }
                    style={{ minHeight: 20 }}
                  />
                )}
              </View>
              <View className={isLast ? "min-w-0 flex-1 pb-0.5" : "min-w-0 flex-1 pb-4"}>
                <Text
                  className={
                    done || current
                      ? "text-body font-bold text-text-primary"
                      : "text-body text-text-muted"
                  }
                >
                  {step.label}
                </Text>
                {subtitle ? (
                  <Text className="mt-0.5 text-caption text-text-secondary">{subtitle}</Text>
                ) : null}
              </View>
            </View>
          );
        })}
      </View>

      <Pressable
        testID="dropoff-full-details"
        onPress={onFullDetails}
        accessibilityRole="button"
        className="gg-touch items-center justify-center"
      >
        <Text className="text-body font-medium text-text-secondary underline">
          View full order details
        </Text>
      </Pressable>
    </ScrollView>
  );
}
