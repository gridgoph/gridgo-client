/**
 * Coming back after Android closed GRIDGO behind the system picker
 * (gridgo-client#548).
 *
 * On a phone short of memory Android may end GRIDGO's process while the file
 * or photo picker is in front. The app then starts again from nothing and
 * lands on Home. Before a picker opens, the step it was opened from is
 * written down (`store/pickerResume.ts`); a restarted app reads it back and
 * returns to that step. These are the rules; the store does the storing.
 */

/** Where a picker was opened from. Only steps that survive a restart are here. */
export type PickerResumeTarget =
  /** The receipt on an Express order's pay panel. The order and its pay window live on GRIDGO. */
  | { kind: "express_receipt"; orderId: string }
  /** The Express Files step: the files already stored, and the plan card that opened it. */
  | { kind: "express_files"; fileIds: string[]; planPreset: string | null };

export type PickerResumeRecord = PickerResumeTarget & {
  /** The account that opened the picker: nobody else is taken back to it. */
  userId: string;
  /** When the picker opened (ms). */
  at: number;
};

/**
 * Long enough to cover a slow look through Photos and a restart, short enough
 * that opening GRIDGO tomorrow does not drop someone into yesterday's step.
 */
export const PICKER_RESUME_MAX_MS = 30 * 60 * 1000;

/** The record a restarted app should act on, or null. */
export function resumeFor(record: PickerResumeRecord | null, userId: string | null, now: number): PickerResumeRecord | null {
  if (!record || !userId || record.userId !== userId) return null;
  const age = now - record.at;
  if (!Number.isFinite(age) || age < 0 || age > PICKER_RESUME_MAX_MS) return null;
  if (record.kind === "express_receipt" && !record.orderId) return null;
  return record;
}

/** Reads a stored record; anything malformed is no record. */
export function parsePickerResume(raw: string | null): PickerResumeRecord | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<PickerResumeRecord> | null;
    if (!value || typeof value.userId !== "string" || typeof value.at !== "number") return null;
    if (value.kind === "express_receipt" && typeof value.orderId === "string") {
      return { kind: "express_receipt", orderId: value.orderId, userId: value.userId, at: value.at };
    }
    if (value.kind === "express_files" && Array.isArray(value.fileIds)) {
      return {
        kind: "express_files",
        fileIds: value.fileIds.filter((id): id is string => typeof id === "string"),
        planPreset: typeof value.planPreset === "string" ? value.planPreset : null,
        userId: value.userId,
        at: value.at,
      };
    }
    return null;
  } catch {
    return null;
  }
}

/** The route a restarted app returns to. The receipt's order is read afresh, so its pay window is GRIDGO's. */
export function resumeRoute(
  record: PickerResumeRecord,
): { pathname: "/express/order/[id]"; params: { id: string } } | { pathname: "/express"; params?: { plan: string } } {
  if (record.kind === "express_receipt") return { pathname: "/express/order/[id]", params: { id: record.orderId } };
  return record.planPreset ? { pathname: "/express", params: { plan: record.planPreset } } : { pathname: "/express" };
}

/** Said on the Files step when the restarted app could not get the pick back. */
export const FILES_PICK_LOST =
  "Your phone closed GRIDGO while the picker was open, so the file you chose did not come through. Your other files are here. Add it again.";

/** Said on the receipt when the photo did not come back with the restarted app. */
export const RECEIPT_PICK_LOST =
  "Your phone closed GRIDGO while the picker was open, so the screenshot did not come through. Add it again.";
