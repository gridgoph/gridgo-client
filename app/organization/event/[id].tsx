import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { ChevronRight } from "lucide-react-native";
import { useCallback, useState } from "react";
import { ScrollView, Text, View } from "react-native";

import { ConfirmDialog } from "@/components/ConfirmDialog";
import { PrintSticker } from "@/components/PrintSticker";
import { PrimaryButton } from "@/components/PrimaryButton";
import { Pressable } from "@/components/Pressable";
import { ErrorState } from "@/components/ErrorState";
import { EventStatusChip, PACK_NOTE, PackButton, PackNotice } from "@/components/organization/EventParts";
import { NotFresh, PartnerGate, ProblemLine, TextButton } from "@/components/organization/MemberParts";
import { Screen } from "@/components/Screen";
import { SkeletonBlock } from "@/components/Skeleton";
import { useThemeColors } from "@/hooks/useTheme";
import { formatPhp } from "@/lib/api";
import { manilaDay } from "@/lib/organization";
import { countOf, EVENT_EDIT_ROUTE } from "@/lib/organizationMembers";
import type { OrganizationEventDetail } from "@/lib/organizationMembersApi";
import { orderReference } from "@/lib/orderReference";
import { useOrganizationEvents } from "@/store/organizationEvents";

/** One event's orders and its statement pack. The total is GRIDGO's own. */
export default function EventScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const event = useOrganizationEvents((s) => (s.event?.id === id ? s.event : null));
  const status = useOrganizationEvents((s) => s.eventStatus);
  const error = useOrganizationEvents((s) => s.eventError);

  useFocusEffect(
    useCallback(() => {
      void useOrganizationEvents.getState().open(id);
    }, [id]),
  );

  return (
    <Screen edges={["bottom"]}>
      <ScrollView className="gg-screen">
        <PartnerGate>
          <View className="gg-page gap-4 pb-10 pt-3">
            {event ? (
              <>
                {status === "failed" && error ? (
                  <NotFresh message={error} onRetry={() => void useOrganizationEvents.getState().open(id)} />
                ) : null}
                <EventDetail event={event} />
              </>
            ) : status === "failed" ? (
              <ErrorState
                label="Event not loaded"
                body={error ?? "GRIDGO could not read this event."}
                onRetry={() => void useOrganizationEvents.getState().open(id)}
              />
            ) : (
              <View className="gap-4" accessibilityRole="progressbar" accessibilityLabel="Loading event">
                <SkeletonBlock className="h-24 w-full rounded-card" />
                <SkeletonBlock className="h-36 w-full rounded-card" />
              </View>
            )}
          </View>
        </PartnerGate>
      </ScrollView>
    </Screen>
  );
}

function EventDetail({ event }: { event: OrganizationEventDetail }) {
  const colors = useThemeColors();
  const deleting = useOrganizationEvents((s) => s.deleting);
  const deleteError = useOrganizationEvents((s) => s.deleteError);
  const [asking, setAsking] = useState(false);
  const open = event.orders.filter((order) => !order.closed).length;
  const closed = event.orders.length - open;

  return (
    <>
      <View className="gap-2">
        <View className="flex-row items-center gap-3">
          <PrintSticker name="events" size={40} />
          <Text className="min-w-0 flex-1 text-h3 text-text-primary" accessibilityRole="header">{event.name}</Text>
        </View>
        <View className="flex-row flex-wrap items-center justify-between gap-2">
          <Text className="text-body text-text-secondary">
            {countOf(event.orderCount, "order", "orders")} · {formatPhp(event.totalMinor)}
          </Text>
          <EventStatusChip status={event.status} />
        </View>
      </View>

      {event.orders.length ? (
        <View className="gg-card-flush">
          {event.orders.map((order, index) => (
            <Pressable
              key={order.orderId}
              accessibilityRole="button"
              accessibilityHint="Open order details"
              onPress={() => router.push(`/order/${order.orderId}`)}
              style={({ pressed }) => pressed ? { opacity: 0.65 } : undefined}
              className={index ? "flex-row items-center gap-2 border-t border-outline-subtle px-4 py-3" : "flex-row items-center gap-2 px-4 py-3"}
              accessible
            >
              <View className="min-w-0 flex-1 gap-1">
                <View className="flex-row flex-wrap justify-between gap-x-3 gap-y-1">
                  <Text className="text-body font-bold text-text-primary">{order.product || "Print order"}</Text>
                  <Text className="text-body font-bold text-text-primary">{formatPhp(order.amountMinor)}</Text>
                </View>
                <Text className="text-caption text-text-secondary">
                  {[manilaDay(order.date) ?? order.date, orderReference(order.orderId)].filter(Boolean).join(" · ")}
                </Text>
                {order.closed ? null : <Text className="text-caption text-text-secondary">Still in progress</Text>}
              </View>
              <ChevronRight size={18} color={colors.textSecondary} aria-hidden />
            </Pressable>
          ))}
        </View>
      ) : (
        <View className="gg-panel">
          <Text className="text-body text-text-secondary">No orders in this event yet. Edit it to choose them.</Text>
        </View>
      )}

      {event.orders.length ? (
        <View className="gg-panel gap-2">
          <View className="flex-row items-center gap-2">
            <PrintSticker name="receipt" size={26} />
            <Text className="min-w-0 flex-1 text-body font-bold text-text-primary">Event statement</Text>
          </View>
          {closed ? (
            <>
              <View className="flex-row gap-3">
                <View className="flex-1">
                  <PackButton boxed event={event} format="pdf" label="PDF" />
                </View>
                <View className="flex-1">
                  <PackButton boxed event={event} format="csv" label="CSV" />
                </View>
              </View>
              <PackNotice id={event.id} />
            </>
          ) : null}
          <Text className="text-caption text-text-secondary">
            {!closed
              ? "The pack is ready once an order in this event is complete. "
              : open
                ? `The pack lists complete orders only. ${countOf(open, "order is", "orders are")} still in progress. `
                : ""}
            {closed ? PACK_NOTE : null}
          </Text>
        </View>
      ) : null}

      <View className="gap-3">
        {deleteError ? <ProblemLine message={deleteError} /> : null}
        <PrimaryButton
          label="Edit event"
          disabled={deleting}
          onPress={() => {
            useOrganizationEvents.getState().startForm(event);
            router.push(EVENT_EDIT_ROUTE);
          }}
        />
        <TextButton tone="error" label={deleting ? "Deleting…" : "Delete event"} disabled={deleting} onPress={() => setAsking(true)} />
      </View>

      <ConfirmDialog
        visible={asking}
        question={`Delete ${event.name}?`}
        body="Only the grouping is deleted. The orders and their receipts stay, and you can put them in another event."
        confirmLabel="Delete event"
        cancelLabel="Keep event"
        tone="destructive"
        onConfirm={() => {
          setAsking(false);
          void useOrganizationEvents
            .getState()
            .remove()
            .then((removed) => {
              if (removed) router.back();
            });
        }}
        onCancel={() => setAsking(false)}
      />
    </>
  );
}
