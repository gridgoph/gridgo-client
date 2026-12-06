/**
 * Coming back after Android closed GRIDGO behind the system picker
 * (gridgo-client#548).
 *
 * On a phone short of memory Android may end GRIDGO's process while the file
 * picker is in front. The app then starts again from nothing on Home, and
 * what was being picked is gone: expo-document-picker keeps its answer only
 * in the process that asked. So before the Express receipt picker opens, the
 * order is written down (`store/pickerResume.ts`), and a restarted app offers
 * it back as one card on Home while GRIDGO still waits on that payment.
 * Nothing navigates by itself.
 * These are the rules; the store does the storing.
 */

import type { Order } from "@/lib/api";
import { acceptFirstStage, isAcceptFirst, payChoices } from "@/lib/acceptFirst";
import { expressView } from "@/lib/expressOrder";
import { serverClockKnown, serverNow } from "@/lib/serverClock";
import { payCountdown } from "@/lib/whoPrints";

/**
 * Where a picker was opened from: the QR receipt on an Express order. The
 * order and its pay window live on GRIDGO, so nothing else needs keeping.
 * (The Files step is not kept: its draft would have to be stored and
 * restored, and the client re-adds from My files instead.)
 */
export type PickerResumeTarget = { kind: "express_receipt"; orderId: string };

export type PickerResumeRecord = PickerResumeTarget & {
  /** The one picker attempt that wrote it: only that attempt's answer removes it. */
  attemptId: string;
  /** The account that opened the picker: nobody else is offered it. */
  userId: string;
  /** When the picker opened (ms). */
  at: number;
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
    if (!value || typeof value.userId !== "string" || typeof value.at !== "number" || typeof value.attemptId !== "string") return null;
    const base = { attemptId: value.attemptId, userId: value.userId, at: value.at };
    if (value.kind === "express_receipt" && typeof value.orderId === "string" && value.orderId) {
      return { kind: "express_receipt", orderId: value.orderId, ...base };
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

/** The card's lines. The pick itself cannot be recovered, and that is said once, here. */
export const RECEIPT_RESUME_TITLE = "Finish paying for your Express order";
export function receiptResumeLine(payLeft: string | null): string {
  const lost = "The screenshot you chose did not come through. Add it again.";
  return payLeft ? `Pay within ${payLeft}. ${lost}` : lost;
}
