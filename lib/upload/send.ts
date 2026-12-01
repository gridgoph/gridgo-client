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
 * A fresh idempotency key for one picked file: the platform's UUID where it
 * has one, else the same v4 shape from `Math.random`. It only has to be
 * unique to this phone's attempts, and this module must load without any
 * native module (upload screens are imported on every launch).
 */
export function newUploadKey(): string {
  const uuid = globalThis.crypto?.randomUUID?.();
  if (uuid) return uuid;
  const hex = Array.from({ length: 32 }, () => Math.floor(Math.random() * 16).toString(16));
  hex[12] = "4";
  hex[16] = "89ab"[Math.floor(Math.random() * 4)];
  const s = hex.join("");
  return `${s.slice(0, 8)}-${s.slice(8, 12)}-${s.slice(12, 16)}-${s.slice(16, 20)}-${s.slice(20)}`;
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
