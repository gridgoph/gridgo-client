/**
 * One upload, the way every client screen sends a file.
 *
 * - A big photo is made smaller first (`preparePhoto`); artwork never is.
 * - The request carries an `Idempotency-Key`. A retry of the same file passes
 *   the same key back in, so a GRIDGO that replays keys answers with the file
 *   it already stored instead of a second copy. One that does not yet is
 *   harmless: it stores the bytes again and the screen keeps the newest id.
 * - Two clocks: a stalled line (no progress for 30 s while sending) is retried
 *   once automatically with the same key; the whole request has a budget
 *   sized to the file (`uploadTotalTimeoutMs`).
 *
 * `onProgress` reaching 1 means every byte left the phone. The screen then
 * says GRIDGO is checking the file (`uploadStage`), never "100%".
 */

import * as api from "@/lib/api";
import { preparePhoto, type PreparedAsset } from "@/lib/upload/compress";
import { UPLOAD_STALL_MS, uploadTotalTimeoutMs } from "@/lib/upload/policy";

export type StartedUpload = api.UploadHandle & {
  /** The idempotency key this upload sent. Pass it back in to retry the same file. */
  key: string;
};

/** The storage code on a failed upload, read by shape so it never depends on a class identity. */
function errorCode(error: unknown): string | null {
  const body = (error as { body?: { error?: unknown } | null } | null)?.body;
  return typeof body?.error === "string" ? body.error : null;
}

/**
 * A fresh idempotency key: a v4 UUID from a secure random source only. A
 * guessable key is a way into someone else's stored answer, so with no secure
 * source this returns "" and the request goes without a key (GRIDGO then
 * treats it as a plain first try, which is safe).
 *
 * `expo-crypto` is required here rather than imported: upload screens load
 * on launch, and a static native import throws in a binary without it
 * (see lib/__tests__/nativeModules.importIsolation.test.ts).
 */
export function newUploadKey(): string {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const made = (require("expo-crypto") as { randomUUID?: () => string }).randomUUID?.();
    if (made) return made.toLowerCase();
  } catch {
    // No native crypto module in this runtime: try the platform's own.
  }
  try {
    const made = globalThis.crypto?.randomUUID?.();
    if (made) return made.toLowerCase();
  } catch {
    // Not a secure context.
  }
  return "";
}

export function startUpload(
  asset: PreparedAsset,
  purpose: string,
  onProgress?: (fraction: number | null) => void,
  { idempotencyKey }: { idempotencyKey?: string | null } = {},
): StartedUpload {
  const key = idempotencyKey || newUploadKey();
  let cancelled = false;
  let current: api.UploadHandle | null = null;

  const send = (file: PreparedAsset) => {
    current = api.uploadFile(file, purpose, onProgress, {
      idempotencyKey: key,
      stallMs: UPLOAD_STALL_MS,
      totalMs: uploadTotalTimeoutMs(file.size ?? asset.size),
    });
    return current.done;
  };

  const done = (async () => {
    const file = await preparePhoto(asset, purpose);
    if (cancelled) throw new api.ApiError(0, { error: "upload_cancelled" });
    try {
      return await send(file);
    } catch (error) {
      if (cancelled || errorCode(error) !== "upload_stalled") throw error;
      // The line went quiet mid-send. Once more, same file, same key.
      onProgress?.(0);
      return await send(file);
    }
  })();

  return {
    key,
    done,
    cancel: () => {
      cancelled = true;
      current?.cancel();
    },
  };
}
