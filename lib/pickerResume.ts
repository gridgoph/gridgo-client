/** Picker attempts that survive Android ending the app behind the picker (gridgo-client#548). */
import type { activeExpressUploads, useExpress } from "@/store/express";
import type { Order } from "@/lib/api";
import { acceptFirstStage, isAcceptFirst, payChoices } from "@/lib/acceptFirst";
import { isPickerCopy } from "@/lib/expressPicker";
import { expressView } from "@/lib/expressOrder";
import { serverClockKnown, serverNow } from "@/lib/serverClock";
import { payCountdown } from "@/lib/whoPrints";

/** Only the user's Files inputs. Quotes, previews and request state are rebuilt. */
type FilesDraft = Pick<ReturnType<typeof useExpress.getState>,
  "files" | "prints" | "links" | "activeFileId" | "planPreset" | "planTarget" | "group" | "printVersion" | "fulfilment" | "place" | "placeSource"
>;
export function filesDraft(state: FilesDraft): FilesDraft {
  const { files, prints, links, activeFileId, planPreset, planTarget, group, printVersion, fulfilment, place, placeSource } = state;
  return { files, prints, links, activeFileId, planPreset, planTarget, group, printVersion, fulfilment, place, placeSource };
}

export type PickerResumeTarget =
  | { kind: "express_files"; draft: FilesDraft; pending?: ReturnType<typeof activeExpressUploads> }
  | { kind: "express_receipt"; orderId: string; payBy?: string | null; reference?: string }
  /** A regular order's artwork: the basket item, and the file a better export takes the place of. */
  | { kind: "artwork"; lineId: string; replaces?: string }
  /**
   * The receipt of a regular checkout: the basket exactly as it stood (its id
   * and version), what the client typed, and the amount the file
   * being picked is for. What the QR last showed has its own place (`store/basketQr`).
   */
  | { kind: "checkout_receipt"; cartId: string; cartVersion: number; reference: string; askedMinor: number | null };

export type PickerResumeRecord = PickerResumeTarget & {
  /** The one picker attempt that wrote it: only that attempt's answer removes it. */
  attemptId: string;
  /** The account that opened the picker: nobody else is offered it. */
  userId: string;
  /** When the picker opened (ms). */
  at: number;
  /** `linkMark` of the link that had started the app. Android only, and older versions neither save nor read it. */
  openedBy?: number;
};

/**
 * The record's own age, on this phone's clock (it was written with it). The
 * pay window, a few minutes, is GRIDGO's and is checked on the order; this
 * only stops an old record lingering.
 */
export const PICKER_RESUME_MAX_MS = 30 * 60 * 1000;

/** The record still worth offering to this account at this time, or null. */
export function resumeFor(record: PickerResumeRecord | null, userId: string | null, now: number): PickerResumeRecord | null {
  if (!record || !userId || record.userId !== userId) return null;
  const age = now - record.at;
  if (!Number.isFinite(age) || age < 0 || age > PICKER_RESUME_MAX_MS) return null;
  return record;
}

/** Reads a stored record; anything malformed is no record. */
export function parsePickerResume(raw: string | null): PickerResumeRecord | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<PickerResumeRecord> | null;
    if (!value || typeof value.userId !== "string" || typeof value.at !== "number" || typeof value.attemptId !== "string" || !value.attemptId) return null;
    const base = {
      attemptId: value.attemptId, userId: value.userId, at: value.at,
      ...(typeof value.openedBy === "number" ? { openedBy: value.openedBy } : {}),
    };
    if (value.kind === "express_receipt" && typeof value.orderId === "string" && value.orderId) {
      const { orderId, payBy, reference } = value;
      if (payBy != null && (typeof payBy !== "string" || !Number.isFinite(Date.parse(payBy)))) return null;
      if (reference !== undefined && typeof reference !== "string") return null;
      return { kind: "express_receipt", orderId, payBy, reference, ...base };
    }
    if (value.kind === "artwork" && typeof value.lineId === "string" && value.lineId) {
      const { lineId, replaces } = value;
      if (replaces !== undefined && typeof replaces !== "string") return null;
      return { kind: "artwork", lineId, ...(replaces ? { replaces } : {}), ...base };
    }
    if (value.kind === "checkout_receipt" && typeof value.cartId === "string" && value.cartId) {
      const { cartId, cartVersion, reference, askedMinor } = value;
      if (typeof cartVersion !== "number" || typeof reference !== "string") return null;
      if (askedMinor !== null && !Number.isSafeInteger(askedMinor)) return null;
      return { kind: "checkout_receipt", cartId, cartVersion, reference, askedMinor: askedMinor as number | null, ...base };
    }
    if (value.kind === "express_files" && value.draft) {
      const { files, prints, links, planPreset, group, printVersion, fulfilment } = value.draft;
      if (!Array.isArray(files) || !Array.isArray(prints) || files.length !== prints.length ||
          !files.every((file, index) => typeof file?.fileId === "string" && typeof file.detectedContentType === "string"
            && typeof file.originalFilename === "string" && prints[index]?.fileId === file.fileId
            && Array.isArray(prints[index].acceptedWarnings))) return null;
      if (!Array.isArray(links) || !links.every(link => typeof link?.url === "string" && typeof link.formatCode === "string")) return null;
      if (group !== null && typeof group?.id !== "string") return null;
      if (planPreset !== null && !["whiteprint", "blue_ink", "blue_paper"].includes(planPreset)) return null;
      if (![1, 2].includes(printVersion) || !["pickup", "delivery"].includes(fulfilment)) return null;
      // Only retry this picker’s own private cache copies, never an arbitrary stored URI.
      const pending = Array.isArray(value.pending) ? value.pending.filter(({ asset, idempotencyKey }) =>
        typeof idempotencyKey === "string" && !!idempotencyKey && typeof asset?.name === "string" &&
        isPickerCopy(asset.uri)
      ) : [];
      return { kind: "express_files", draft: filesDraft(value.draft), pending, ...base };
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Whether a freshly read order still waits on this client's QR receipt, and
 * until when (GRIDGO's `payBy`). Null once it is paid, cancelled, moved to
 * another shop, out of time, or QR is no longer offered.
 */
export function receiptStillDue(order: Order, now: number, clockKnown: boolean): { payBy: string | null } | null {
  const express = order.expressOrder;
  if (!express) return null;
  if (isAcceptFirst(express)) {
    const stage = acceptFirstStage(order, now, clockKnown);
    // A new receipt after a rejection has no window and no options: Express Pay takes QR (gridgo-api#573).
    if (stage === "resend_receipt") return { payBy: null };
    if (stage !== "pay") return null;
    if (!payChoices(express.payment?.options?.methods).qr.available) return null;
    return { payBy: express.payBy ?? express.payment?.options?.payBy ?? null };
  }
  return expressView(order, null, now, clockKnown).phase === "pay_now" ? { payBy: express.payBy ?? null } : null;
}

/**
 * Whether GRIDGO's pay window has closed right now: GRIDGO's time, read at
 * the call rather than from the last rendered second, against its `payBy`.
 * Unknown time never closes it here; GRIDGO's cancel does (review of #519).
 */
export function payWindowClosed(payBy: string | null | undefined): boolean {
  if (!payBy || !serverClockKnown()) return false;
  const deadline = Date.parse(payBy);
  return Number.isFinite(deadline) && deadline <= serverNow().getTime();
}

/** The time left to pay, as the card says it; null without GRIDGO's clock. */
export function payLeftLabel(payBy: string | null, now: number, clockKnown: boolean): string | null {
  return clockKnown ? (payCountdown(payBy, now)?.label ?? null) : null;
}

/** Fallback for a receipt attempt with no returned Android result, including older builds. */
export const RECEIPT_RESUME_TITLE = "Finish paying for your Express order";
export function receiptResumeLine(payLeft: string | null, closed = false): string {
  // Closed without choosing: say what a regular checkout says, not that a screenshot was lost.
  const lost = closed ? CHECKOUT_RESUME_LINE : "The screenshot you chose did not come through. Add it again.";
  return payLeft ? `Pay within ${payLeft}. ${lost}` : lost;
}

/** The same for a regular checkout: nothing is counting down, and the basket itself is safe. */
export const CHECKOUT_RESUME_TITLE = "Finish your order";
export const CHECKOUT_RESUME_LINE = "Your payment receipt was not added. Add it again.";
/** On checkout's own receipt box, when the client comes back without the file. */
export const CHECKOUT_RECEIPT_LOST = "Your receipt was not added. Add it again.";
