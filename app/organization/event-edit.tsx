import { router, useFocusEffect } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { Keyboard, Text, View, type TextInput } from "react-native";

import { EmptyState } from "@/components/EmptyState";
import { ErrorState } from "@/components/ErrorState";
import { CheckboxRow } from "@/components/form/CheckboxRow";
import { FormField } from "@/components/form/FormField";
import { SearchField } from "@/components/form/SearchField";
import { TextField } from "@/components/form/TextField";
import { FormScreen } from "@/components/FormScreen";
import { NotFresh, PartnerGate, ProblemLine, Segments } from "@/components/organization/MemberParts";
import { PrimaryButton } from "@/components/PrimaryButton";
import { SkeletonList } from "@/components/Skeleton";
import { useRowsInSteps } from "@/hooks/useRowsInSteps";
import { formatPhp } from "@/lib/api";
import { matchesQuery, ORDER_CONTROLS_MIN } from "@/lib/orderList";
import { orderReference } from "@/lib/orderReference";
import { orderStateMeta } from "@/lib/orderState";
import { manilaDay } from "@/lib/organization";
import { EVENT_ORDER_LIMIT, EVENTS_ROUTE, eventRoute } from "@/lib/organizationMembers";
import { useOrganizationEvents } from "@/store/organizationEvents";
import { useOrganizationMembers } from "@/store/organizationMembers";

type Filter = "all" | "selected";

export default function EventEditScreen() {
  const editingId = useOrganizationEvents((s) => s.editingId);
  const unavailable = useOrganizationEvents((s) => s.editingId !== (s.event?.id ?? null));
  const name = useOrganizationEvents((s) => s.name);
  const picked = useOrganizationEvents((s) => s.picked);
  const taken = useOrganizationEvents((s) => s.taken);
  const orders = useOrganizationEvents((s) => s.orders);
  const status = useOrganizationEvents((s) => s.ordersStatus);
  const ordersError = useOrganizationEvents((s) => s.ordersError);
  const saving = useOrganizationEvents((s) => s.saving);
  const saveError = useOrganizationEvents((s) => s.saveError);
  const partner = useOrganizationMembers((s) => s.partner);
  const [tried, setTried] = useState(false);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const input = useRef<TextInput>(null);
  const focused = useRef(false);
  const store = useOrganizationEvents.getState();
  const noName = tried && !name.trim();
  const full = picked.length >= EVENT_ORDER_LIMIT;
  const controls = orders.length >= ORDER_CONTROLS_MIN;
  const visible = !controls ? orders : orders.filter((order) =>
    filter === "selected" ? picked.includes(order.id) : matchesQuery(order, query),
  );
  const rows = useRowsInSteps(visible.length, filter + query);

  useFocusEffect(
    useCallback(() => {
      focused.current = true;
      void useOrganizationEvents.getState().loadOrders();
      return () => { focused.current = false; };
    }, []),
  );

  const save = async () => {
    if (!name.trim()) {
      setTried(true);
      input.current?.focus();
      return;
    }
    Keyboard.dismiss();
    const id = await store.save();
    if (!id || !focused.current) return;
    if (editingId) router.back();
    else router.replace(eventRoute(id));
  };

  if (unavailable) {
    return (
      <FormScreen>
        <PartnerGate>
          <View className="gg-page pt-4">
            <EmptyState title="Event unavailable" actionLabel="Back to events" onAction={() => router.dismissTo(EVENTS_ROUTE)} />
          </View>
        </PartnerGate>
      </FormScreen>
    );
  }

  return (
    <FormScreen
      onScroll={rows.onScroll}
      footer={partner === "none" ? undefined : (
        <View className="gg-page gap-2 border-t border-outline-subtle bg-canvas py-3">
          {saveError ? <ProblemLine message={saveError} /> : null}
          <PrimaryButton label={saving ? "Saving…" : "Save event"} disabled={saving} onPress={() => void save()} />
        </View>
      )}
    >
      <PartnerGate>
        <View className="gg-page gap-5 py-4">
          <FormField label="Event name" error={noName ? "Give the event a name." : null}>
            <TextField
              inputRef={input}
              value={name}
              onChangeText={store.setName}
              placeholder="e.g. Sports Day"
              accessibilityLabel="Event name"
              maxLength={120}
              editable={!saving}
              invalid={noName}
            />
          </FormField>

          <View className="gap-3">
            {controls ? (
              <>
                <Segments<Filter>
                  options={[{ value: "all", label: "All orders" }, { value: "selected", label: `Selected (${picked.length})` }]}
                  value={filter}
                  onChange={(next) => {
                    if (next === filter) return;
                    Keyboard.dismiss();
                    setFilter(next);
                    setQuery("");
                  }}
                />
                {filter === "all" ? (
                  <SearchField label="Find an order" placeholder="Order name or number" value={query} onChange={setQuery} />
                ) : null}
              </>
            ) : orders.length ? (
              <Text className="text-body-lg font-bold text-text-primary">Orders</Text>
            ) : null}
            {full ? <Text className="text-body text-text-secondary">Limit reached. Remove an order to add another.</Text> : null}
            {orders.length && status === "failed" ? (
              <NotFresh message={ordersError ?? "Could not refresh orders."} onRetry={() => void store.loadOrders()} />
            ) : null}
            {visible.length ? (
              <View className="gg-card-flush">
                {visible.slice(0, rows.count).map((order, index) => {
                  const checked = picked.includes(order.id);
                  const blocked = taken.includes(order.id);
                  const amount = order.totalMinor == null ? null : formatPhp(order.totalMinor);
                  const date = manilaDay(order.createdAt);
                  const line = [date && `Ordered ${date}`, amount].filter(Boolean).join(" · ");
                  const state = blocked ? "Unavailable for this event" : orderStateMeta(order).label;
                  const hint = [line, [orderReference(order.id), state].filter(Boolean).join(" · ")].filter(Boolean).join("\n");
                  return (
                    <View key={order.id} className={index ? "border-t border-outline-subtle px-4 py-1" : "px-4 py-1"}>
                      <CheckboxRow
                        checked={checked}
                        onChange={() => store.togglePicked(order.id)}
                        disabled={saving || blocked || (full && !checked)}
                        label={order.title}
                        hint={hint}
                      />
                    </View>
                  );
                })}
              </View>
            ) : controls ? (
              <Text className="text-body text-text-secondary" accessibilityLiveRegion="polite">
                {filter === "selected" ? "Select an order from All orders." : "No matching orders."}
              </Text>
            ) : status === "failed" ? (
              <ErrorState label="Orders not loaded" body={ordersError ?? "Check your connection."} onRetry={() => void store.loadOrders()} />
            ) : status === "ready" ? (
              <Text className="text-body text-text-secondary">No orders yet. Save this event and add orders later.</Text>
            ) : (
              <SkeletonList count={3} />
            )}
          </View>
        </View>
      </PartnerGate>
    </FormScreen>
  );
}
