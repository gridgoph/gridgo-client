/**
 * The four stages a print job passes through, as a person tells the story.
 *
 * The legacy GRIDGO app put this rail on every notification, and it is the
 * reason a notification there was worth reading: it did not only say something
 * changed, it showed where the job had got to. This is that idea against the
 * v2 states.
 *
 * Deliberately coarse. The platform has twenty states; a client has four
 * questions — is it accepted, is it being made, is it moving, is it here. The
 * exact state still has its own label on the order screen, from
 * `lib/orderState.ts`, and this never replaces it.
 */

export type OrderStageKey =
  | "order"
  | "printing"
  | "dispatch"
  | "delivered"
  | "to_office"
  | "counter"
  | "ready"
  | "collected";

export type OrderStage = {
  key: OrderStageKey;
  label: string;
};

export type FulfilmentRailKind = "delivery" | "collect" | "shop";

export const ORDER_STAGES: OrderStage[] = [
  { key: "order", label: "Order" },
  { key: "printing", label: "Printing" },
  { key: "dispatch", label: "Dispatch" },
  { key: "delivered", label: "Delivered" },
];

/** A collect job never "dispatches" to the client. It comes to the counter. */
export const COLLECT_STAGES: OrderStage[] = [
  { key: "order", label: "Order" },
  { key: "printing", label: "Printing" },
  { key: "to_office", label: "To office" },
  { key: "counter", label: "Counter" },
];

/**
 * An Express pickup never leaves the shop that printed it: no rider, no
 * office. It is ready there, and the client collects it there.
 */
export const SHOP_STAGES: OrderStage[] = [
  { key: "order", label: "Order" },
  { key: "printing", label: "Printing" },
  { key: "ready", label: "Ready" },
  { key: "collected", label: "Collected" },
];

/**
 * Everything from the request being drafted to the up-front payment clearing is
 * still "Order": nothing has been made yet, whoever the job is sitting with.
 */
const STAGE_BY_STATE: Record<string, OrderStageKey> = {
  draft: "order",
  submitted: "order",
  needs_qa: "order",
  client_correction: "order",
  proof_approval: "order",
  approved_for_matching: "order",
  supplier_assigned: "order",
  awaiting_initial_payment: "order",
  initial_payment_review: "order",
  awaiting_downpayment: "order",
  downpayment_review: "order",
  payment_authorized: "order",

  production: "printing",
  supplier_self_qc: "printing",

  ready_for_dispatch: "dispatch",
  rider_assigned: "dispatch",
  picked_up: "dispatch",
  out_for_delivery: "dispatch",

  delivered: "delivered",
  issue_window_open: "delivered",
  completed: "delivered",
  payout_released: "delivered",
};

const COLLECT_STAGE_BY_STATE: Record<string, OrderStageKey> = {
  ...STAGE_BY_STATE,
  ready_for_dispatch: "to_office",
  rider_assigned: "to_office",
  picked_up: "to_office",
  out_for_delivery: "to_office",
  awaiting_collection: "counter",
  delivered: "counter",
  issue_window_open: "counter",
  completed: "counter",
  payout_released: "counter",
};

const SHOP_STAGE_BY_STATE: Record<string, OrderStageKey> = {
  ...STAGE_BY_STATE,
  ready_for_dispatch: "ready",
  delivered: "collected",
  issue_window_open: "collected",
  completed: "collected",
  payout_released: "collected",
};

/** `atShop`: `collectsAtShop(order)`, an Express pickup. */
export function fulfilmentRailKind(
  fulfillmentMode?: string | null,
  atShop = false,
): FulfilmentRailKind {
  if (fulfillmentMode !== "pickup") return "delivery";
  return atShop ? "shop" : "collect";
}

export function stagesForRail(kind: FulfilmentRailKind): OrderStage[] {
  if (kind === "shop") return SHOP_STAGES;
  return kind === "collect" ? COLLECT_STAGES : ORDER_STAGES;
}

const STAGE_MAPS: Record<FulfilmentRailKind, Record<string, OrderStageKey>> = {
  delivery: STAGE_BY_STATE,
  collect: COLLECT_STAGE_BY_STATE,
  shop: SHOP_STAGE_BY_STATE,
};

/**
 * How far along an order is, or null when the state is not one this app
 * knows. Null draws no rail — an invented position is worse than none.
 */
export function orderStageIndex(
  state: string | null | undefined,
  fulfillmentMode?: string | null,
  atShop = false,
): number | null {
  if (!state) return null;
  const kind = fulfilmentRailKind(fulfillmentMode, atShop);
  const key = STAGE_MAPS[kind][state];
  if (!key) return null;
  const index = stagesForRail(kind).findIndex((stage) => stage.key === key);
  return index >= 0 ? index : null;
}
