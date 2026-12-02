/**
 * One upload, the way every client screen sends a file.
 *
 * - A big photo is made smaller first (`preparePhoto`); artwork never is.
 * - The file is weighed (the picker's figure, else a stat) and refused here,
 *   with both numbers, when it is over its purpose's limit (`lib/upload/limits.ts`)
 *   or empty. Nothing is sent that GRIDGO would turn away for its size.
 * - The request carries an `Idempotency-Key`. A retry of the same file passes
 *   the same key back in, and GRIDGO answers `200` with the file it already
 *   stored instead of keeping a second copy. A key GRIDGO says is spent
 *   (`idempotency_file_unavailable`, `idempotency_key_conflict`) is replaced
 *   with a fresh one once, automatically.
 * - Three clocks: a stalled line (no progress for 45 s while sending) is
 *   retried once automatically with the same key; the transfer has a budget
 *   sized to the file; GRIDGO's check after the last byte has its own.
 * - `409 upload_in_progress` (an earlier try of this file is still finishing)
 *   is asked again after its `Retry-After`, a few times.
 *
 * `onProgress` reaching 1 means every byte left the phone. The screen then
 * says GRIDGO is checking the file (`uploadStage`), never "100%".
 */

import * as api from "@/lib/api";
import { preparePhoto, type PreparedAsset } from "@/lib/upload/compress";
import { measureFileSize } from "@/lib/upload/fileSize";
import { isOverLimit, uploadLimitBytes } from "@/lib/upload/limits";
import {
  UPLOAD_CHECK_MS,
  UPLOAD_IN_PROGRESS_TRIES,
  UPLOAD_STALL_MS,
  uploadInProgressWaitMs,
  uploadTotalTimeoutMs,
} from "@/lib/upload/policy";

export type StartedUpload = api.UploadHandle & {
  /** The idempotency key this upload sent. Pass it back in to retry the same file. */
  key: string;
};

export type StartUploadOptions = {
  idempotencyKey?: string | null;
  /** A stricter limit than the purpose's own (Express takes 64 MB). */
  maxBytes?: number | null;
};

/** The storage code on a failed upload, read by shape so it never depends on a class identity. */
export function uploadErrorCode(error: unknown): string | null {
  const body = (error as { body?: { error?: unknown } | null } | null)?.body;
  return typeof body?.error === "string" ? body.error : null;
}

/**
 * Refused on this phone before anything was sent: over the limit, or empty.
 * The same bytes would be refused again, so a screen offers another file
 * rather than Try again.
 */
export function isLocalRefusal(error: unknown): boolean {
  const body = (error as { body?: { local?: unknown } | null } | null)?.body;
  return body?.local === true;
}

/** Codes that mean "this key is spent": the same file goes again under a new key. */
const SPENT_KEY = new Set(["idempotency_file_unavailable", "idempotency_key_conflict"]);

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

/**
 * Weigh a file against its limit. Resolves the size it measured (null when
 * nobody could tell), or rejects with the refusal a screen words through
 * `artworkErrorMessage` / `uploadSizeRefusal`.
 */
export async function checkUploadSize(
  asset: PreparedAsset,
  purpose: string,
  maxBytes?: number | null,
): Promise<number | null> {
  const size = await measureFileSize(asset);
  if (size === 0) throw new api.ApiError(0, { error: "file_empty", local: true });
  const limit = uploadLimitBytes(purpose, asset, maxBytes);
  if (isOverLimit(size, limit)) {
    throw new api.ApiError(0, { error: "file_too_large", maxBytes: limit, size, purpose, local: true });
  }
  return size;
}

export function startUpload(
  asset: PreparedAsset,
  purpose: string,
  onProgress?: (fraction: number | null) => void,
  { idempotencyKey, maxBytes }: StartUploadOptions = {},
): StartedUpload {
  let key = idempotencyKey || newUploadKey();
  let cancelled = false;
  let current: api.UploadHandle | null = null;
  let wake: (() => void) | null = null;

  const stopIfCancelled = () => {
    if (cancelled) throw new api.ApiError(0, { error: "upload_cancelled" });
  };

  /** A wait that Cancel ends at once. */
  const pause = (ms: number) =>
    new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, ms);
      wake = () => {
        clearTimeout(timer);
        resolve();
      };
    }).finally(() => {
      wake = null;
    });

  const handle = {
    key,
    cancel: () => {
      cancelled = true;
      wake?.();
      current?.cancel();
    },
  } as StartedUpload;

  handle.done = (async () => {
    const file = await preparePhoto(asset, purpose);
    stopIfCancelled();
    // Weighed after preparing: the smaller photo is what goes, and is what
    // the limit applies to.
    const size = await checkUploadSize(file, purpose, maxBytes);
    stopIfCancelled();
    const limit = uploadLimitBytes(purpose, file, maxBytes);
    const sized: PreparedAsset = size != null ? { ...file, size } : file;

    const send = () => {
      stopIfCancelled();
      current = api.uploadFile(sized, purpose, onProgress, {
        idempotencyKey: key,
        stallMs: UPLOAD_STALL_MS,
        totalMs: uploadTotalTimeoutMs(size, limit),
        checkMs: UPLOAD_CHECK_MS,
      });
      return current.done;
    };

    let stalledOnce = false;
    let freshKey = false;
    let waits = 0;
    for (;;) {
      try {
        return await send();
      } catch (error) {
        if (cancelled) throw new api.ApiError(0, { error: "upload_cancelled" });
        const code = uploadErrorCode(error);
        if (code === "upload_stalled" && !stalledOnce) {
          // The line went quiet mid-send. Once more, same file, same key.
          stalledOnce = true;
          onProgress?.(0);
          continue;
        }
        if (code && SPENT_KEY.has(code) && !freshKey) {
          // GRIDGO cannot replay this key: the same file, as a new upload.
          freshKey = true;
          key = newUploadKey();
          handle.key = key;
          onProgress?.(0);
          continue;
        }
        if (code === "upload_in_progress" && waits < UPLOAD_IN_PROGRESS_TRIES) {
          // An earlier try of this file is still being stored. Its answer
          // comes back to this key once it is ready.
          const retryAfter = (error as { body?: { retryAfterSeconds?: number | null } }).body?.retryAfterSeconds;
          onProgress?.(1);
          await pause(uploadInProgressWaitMs(retryAfter, waits));
          waits += 1;
          stopIfCancelled();
          onProgress?.(0);
          continue;
        }
        if (code === "file_too_large" && size != null && error instanceof api.ApiError) {
          // GRIDGO's limit, said with this file's own size beside it.
          const body = error.body && typeof error.body === "object" ? error.body : {};
          throw new api.ApiError(error.status, { ...body, size, purpose });
        }
        throw error;
      }
    }
  })();
  return handle;
}
