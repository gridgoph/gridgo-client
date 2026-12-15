import type { Notification } from "@/lib/api";
import type { PendingRequest } from "@/lib/serviceOrderApi";

export function requestState(row: PendingRequest) {
  if (row.status === "agreed") return "Ready to pay";
  if (row.actionBy === "client" && row.status === "discussing") return "Review offer";
  if (row.actionBy === "supplier") return "Waiting for shop";
  if (row.actionBy === "admin") return "Waiting for GRIDGO";
  return "View request";
}

export function requestPath(row: PendingRequest) {
  return `/services?category=${encodeURIComponent(row.categoryCode ?? "")}&requestId=${encodeURIComponent(row.id)}` as const;
}

export function requestAlertPath(row: Pick<Notification, "type" | "orderFlowRequestId">) {
  const id = row.orderFlowRequestId;
  return row.type === "order_flow_update" && id && /^[\w-]+$/.test(id)
    ? `/services?requestId=${id}` as const
    : null;
}
