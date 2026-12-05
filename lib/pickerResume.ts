/**
 * Coming back after Android closed GRIDGO behind the system picker
 * (gridgo-client#548).
 *
 * On a phone short of memory Android may end GRIDGO's process while the file
 * picker is in front. The app then starts again from nothing on Home, and
 * what was being picked is gone: expo-document-picker keeps its answer only
 * in the process that asked. So before a picker opens, the step it was
 * opened from is written down (`store/pickerResume.ts`), and a restarted app
 * offers that step back as one card on Home. Nothing navigates by itself.
 * These are the rules; the store does the storing.
 */

import type { Order } from "@/lib/api";
import { acceptFirstStage, isAcceptFirst, payChoices } from "@/lib/acceptFirst";
import { expressView } from "@/lib/expressOrder";
import { payCountdown } from "@/lib/whoPrints";

/** Where a picker was opened from. */
export type PickerResumeTarget =
  /** The QR receipt on an Express order. The order and its pay window live on GRIDGO. */
  | { kind: "express_receipt"; orderId: string }
  /** The Express Files step: the files already stored, and the plan card that opened it. */
  | { kind: "express_files"; fileIds: string[]; planPreset: string | null };

export type PickerResumeRecord = PickerResumeTarget & {
  /** The one picker attempt that wrote it: only that attempt's answer removes it. */
  attemptId: string;
  /** The account that opened the picker: nobody else is offered it. */
  userId: string;
  /** When the picker opened (ms). */
  at: number;
};

/**
 * Long enough to cover a slow look through Files and a restart, short enough
 * that opening GRIDGO tomorrow does not offer yesterday's step.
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
    if (value.kind === "express_files" && Array.isArray(value.fileIds)) {
      return {
        kind: "express_files",
        fileIds: value.fileIds.filter((id): id is string => typeof id === "string"),
        planPreset: typeof value.planPreset === "string" ? value.planPreset : null,
        ...base,
      };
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
    if (acceptFirstStage(order, now, clockKnown) !== "pay") return null;
    if (!payChoices(express.payment?.options?.methods).qr.available) return null;
    return { payBy: express.payBy ?? express.payment?.options?.payBy ?? null };
  }
  return expressView(order, null, now, clockKnown).phase === "pay_now" ? { payBy: express.payBy ?? null } : null;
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
export const FILES_RESUME_TITLE = "Continue your Express files";
export const FILES_RESUME_LINE = "The file you were choosing did not come through. Your other files are kept. Add it again.";

/** Said on Files when some of the kept files could not be read back. */
export function filesRestoreProblem(failed: number): string | null {
  if (failed <= 0) return null;
  return failed === 1
    ? "One of your files could not be brought back. Add it again."
    : `${failed} of your files could not be brought back. Add them again.`;
}
