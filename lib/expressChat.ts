/*
  An Express order's chat with its shop (report 2F969819, gridgo-client#482;
  gridgo-api `docs/ORDER_CLIENT_SHOP_CHAT_API.md#express-order-chat-and-shared-shop-inbox`).

  Same route as the regular order conversation, with what Express adds: it
  opens as soon as the order is sent (the shop may still be deciding), a shop
  reply carries the staff member's first name and shop, the shop's accept and
  ready steps arrive as system lines, the server writes `[number hidden]` where
  it removed a number, wallet number or payment QR, and the quick replies come
  from the API. Calling is not built yet: the API says
  `calling.available: false`, so Call stays off with `CALL_LATER`.

  Only reading and wording lives here; `components/express/ExpressChat.tsx`
  draws it.
*/

import type { Order } from "@/lib/api";
import { acceptFirstStage, clockLabel, isAcceptFirst } from "@/lib/acceptFirst";
import { orderReference } from "@/lib/orderReference";
import { orderLine } from "@/lib/printerMap";
import type { ExpressChatMessage } from "@/lib/expressChatPayload";

export {
  expressChatFrom,
  expressMessageFrom,
  type ExpressChatAttachment,
  type ExpressChatInfo,
  type ExpressChatMessage,
  type ExpressChatStatus,
  type ExpressQuickReply,
} from "@/lib/expressChatPayload";

export type BodySegment = { kind: "text"; text: string } | { kind: "hidden" };

/** The chip's words where the server removed a number. */
export const NUMBER_HIDDEN = "number hidden";
/** Said wherever Call shows while calling is not built. */
export const CALL_LATER = "Calls come in a later update";
export const CHAT_OPENS_LINE = "Chat opens once your order is sent";
export const COMPOSER_PLACEHOLDER = "Message about your order";
export const EXPRESS_CHAT_POLL_MS = 5_000;
export const EXPRESS_MESSAGE_MAX = 1000;

const MARKERS = /\[(?:number|contact) hidden\]/g;

/** Splits a masked body around each `[number hidden]`, so the gap reads as a chip. */
export function bodySegments(body: string): BodySegment[] {
  const segments: BodySegment[] = [];
  let from = 0;
  for (const match of body.matchAll(MARKERS)) {
    const before = body.slice(from, match.index).trim();
    if (before) segments.push({ kind: "text", text: before });
    segments.push({ kind: "hidden" });
    from = (match.index ?? 0) + match[0].length;
  }
  const rest = body.slice(from).trim();
  if (rest) segments.push({ kind: "text", text: rest });
  return segments;
}

export function hidesSomething(message: Pick<ExpressChatMessage, "body" | "hiddenFiles">): boolean {
  return message.hiddenFiles > 0 || bodySegments(message.body).some((segment) => segment.kind === "hidden");
}

/** "Sample Print Hub accepted your order": the client reads the shop, not who tapped. */
export function systemLine(message: Pick<ExpressChatMessage, "systemEvent" | "senderShop">, shopName: string): string {
  const shop = message.senderShop ?? shopName;
  if (message.systemEvent === "price_discussion_started") return `${shop} wants to discuss the price`;
  if (message.systemEvent === "price_offer") return `${shop} sent a new price`;
  // The client reads "Shop lowered the price", never the server's own sentence (gridgo-api#570).
  if (message.systemEvent === "price_lowered") return "Shop lowered the price";
  return message.systemEvent === "ready" ? `${shop} marked it ready` : `${shop} accepted your order`;
}

/** "Mila" bold, then "· Sample Print Hub", over a shop reply. Null when the reply carries no name. */
export function senderLine(message: Pick<ExpressChatMessage, "mine" | "senderFirstName" | "senderShop">) {
  if (message.mine || !message.senderFirstName) return null;
  return { name: message.senderFirstName, shop: message.senderShop };
}

/** "2:41 PM" in Davao time. */
export function messageTime(at: string): string {
  return new Date(at).toLocaleTimeString("en-PH", { timeZone: "Asia/Manila", hour: "numeric", minute: "2-digit" });
}

/**
 * The lock note. Before acceptance it says what is hidden; once the shop has
 * accepted, that anyone on its team can answer. The call sentence is said only
 * while there is a call button that works.
 */
export function privacyNote(accepted: boolean, callingAvailable: boolean): string {
  if (accepted) {
    return "Anyone on the shop team can reply. You see who answered. Numbers and payment QR codes stay hidden.";
  }
  return `Numbers, wallet numbers and payment QR codes are hidden. Keep the chat about the job.${
    callingAvailable ? " Call the shop with the call button." : ""
  }`;
}

/** Where the lock note sits: after the first message something was hidden from, else at the end. */
export function noteAfterId(messages: readonly ExpressChatMessage[]): string | null {
  return messages.find(hidesSomething)?.id ?? null;
}

/** "SP" for Sample Print Hub, "CO" for Corner. */
export function initialsOf(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const letters = words.length > 1 ? words[0][0] + words[1][0] : (words[0] ?? "").slice(0, 2);
  return letters.toUpperCase() || "?";
}

/** A stable colour slot (0–3) for a staff member's initial. */
export function avatarSlot(name: string): number {
  let sum = 0;
  for (const char of name) sum += char.charCodeAt(0);
  return sum % 4;
}

/** Whether the shop has accepted this order, so it is no longer only asking. */
export function shopAccepted(order: Pick<Order, "state" | "expressOrder">): boolean {
  const express = order.expressOrder;
  if (!express) return false;
  if (express.status === "accepted" || express.status === "printing" || express.status === "ready") return true;
  return !["supplier_assigned", "submitted", "needs_qa", "draft", "cancelled"].includes(order.state ?? "");
}

export type OrderBar = {
  tone: "waiting" | "done" | "plain";
  title: string;
  line: string | null;
};

/**
 * The client's own files on this order, in order. A prepared copy is named
 * "print-ready.pdf" by GRIDGO, so the upload behind it is the one the client
 * knows (UX review C-15).
 */
export function clientFileIds(order: Pick<Order, "expressOrder">): string[] {
  return [...new Set((order.expressOrder?.printSettings ?? []).map((row) => row.sourceFileId ?? row.fileId))];
}

/** The name GRIDGO gives the copy it prepares for printing; never the client's. */
const PREPARED_COPY_NAME = "print-ready.pdf";

function isPreparedCopyName(name: string | null | undefined): boolean {
  return (name ?? "").trim().toLowerCase() === PREPARED_COPY_NAME;
}

/**
 * The file half of the bar: the client's file name, "3 files" for several,
 * and nothing while the name of a prepared copy's upload is still being read.
 * An older payload names the prepared copy with no upload behind it; the
 * pages and settings carry the line then (review of C-15).
 */
export function chatFileLabel(order: Pick<Order, "expressOrder" | "artworkName">, clientFileName: string | null): string | null {
  const ids = clientFileIds(order);
  if (ids.length > 1) return `${ids.length} files`;
  if (clientFileName && !isPreparedCopyName(clientFileName)) return clientFileName;
  const prepared = (order.expressOrder?.printSettings ?? []).some((row) => row.sourceFileId);
  return prepared || isPreparedCopyName(order.artworkName) ? null : order.artworkName;
}

/**
 * "5 pages · A4 · Colour by page": a per-page order says its colour is set
 * page by page, never "Colour" for a file that is mostly B&W.
 */
export function chatPrintLine(order: Pick<Order, "expressOrder">): string | null {
  const express = order.expressOrder;
  const settings = express?.printSettings ?? [];
  if (!settings.length) return null;
  const pages = express?.money?.printedPages ?? settings.reduce((sum, row) => sum + (row.pages?.printed ?? 0) * (row.copies || 1), 0);
  const perPage = settings.some((row) => row.printVersion === 2);
  const prints = settings.map((row) => ({ ...row, product: row.productType }));
  return orderLine(prints as Parameters<typeof orderLine>[0], pages || null, false, perPage);
}

/** The bar under the header: where the order is, then the file and its print. */
export function orderBar(order: Order, now: number, clientFileName: string | null = null): OrderBar {
  const express = order.expressOrder;
  const print = chatPrintLine(order);
  const file = chatFileLabel(order, clientFileName);
  if (order.state === "cancelled") {
    return { tone: "plain", title: "This request was closed", line: [file, print].filter(Boolean).join(" · ") || null };
  }
  const stage = express && isAcceptFirst(express) ? acceptFirstStage(order, now) : null;
  // Refused, rerouting or out of shops: nobody has said yes yet, so no clock and no "Accepted".
  const asking = stage === "waiting" || stage === "rerouted";
  if (stage && !asking && !shopAccepted(order)) {
    return { tone: "plain", title: "Finding a shop", line: [file, print].filter(Boolean).join(" · ") || null };
  }
  const waiting = stage ? asking : !shopAccepted(order);
  if (waiting) {
    const clock = clockLabel(express?.acceptBy ?? null, now);
    return {
      tone: "waiting",
      title: clock ? `Waiting for them to accept · ${clock}` : "Waiting for them to accept",
      line: [file, print].filter(Boolean).join(" · ") || null,
    };
  }
  const extras = express?.priceMode === "fixed" ? [] : (express?.shopExtras?.items ?? []).map((item) => item.label);
  const line = [orderReference(order.id), print, ...extras].filter(Boolean).join(" · ") || null;
  const state = order.state;
  if (state === "ready_for_dispatch" || state === "awaiting_collection" || express?.status === "ready") {
    return { tone: "done", title: order.fulfillmentMode === "delivery" ? "Ready for the rider" : "Ready for pickup", line };
  }
  if (["picked_up", "out_for_delivery", "rider_assigned"].includes(state)) {
    return { tone: "done", title: order.fulfillmentMode === "delivery" ? "On its way" : "Picked up", line };
  }
  if (["issue_window_open", "delivered", "completed", "payout_released"].includes(state)) {
    return { tone: "done", title: order.fulfillmentMode === "delivery" ? "Delivered" : "Picked up", line };
  }
  if (state === "awaiting_initial_payment") return { tone: "done", title: "Accepted · pay to start printing", line };
  return { tone: "done", title: "Accepted · printing", line };
}

/** Copy for a send that did not go through. */
export function expressSendError(code: string | null): string {
  if (code === "client_shop_chat_read_only") return "This chat is closed, so no new messages can be sent.";
  if (code === "client_shop_chat_not_available") return "Chat opens once your order is sent.";
  if (code === "too_many_requests") return "You are sending messages too fast. Wait a moment and try again.";
  if (code === "quick_message_unavailable") return "That quick reply is not available now. Type your message instead.";
  if (code === "invalid_request") return `Write a message of up to ${EXPRESS_MESSAGE_MAX} characters.`;
  return "That did not reach the shop. Check your connection and send it again.";
}

/** Why the chat cannot be shown at all, or null for an error a retry may fix. */
export function expressChatClosedFor(code: string | null): string | null {
  if (code === "forbidden" || code === "order_not_found" || code === "not_found") {
    return "Only you and the shop on this order can read its chat.";
  }
  return null;
}
