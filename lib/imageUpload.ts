/**
 * One picked image streamed to `POST /files`, as a slot a form can draw:
 * sending with its progress, stored with the server's id, or failed with a
 * sentence the client can act on. Shared by the refund draft and the problem
 * report, which upload the same `refund_evidence` photos.
 *
 * Transfer progress is not success: only a `201` carrying a `fileId` makes a
 * slot `stored` (`lib/artworkUpload.ts`).
 */

import * as api from "@/lib/api";
import { artworkErrorMessage } from "@/lib/artworkUpload";
import { startUpload } from "@/lib/upload/send";

export type ImageUpload = {
  key: string;
  phase: "sending" | "stored" | "failed";
  fileName: string;
  localUri: string | null;
  /** Only a `201` with an id sets this. Transfer progress is not success. */
  fileId: string | null;
  progress: number | null;
  error: string | null;
  /** The picked type and size, kept so Try again sends the same file. */
  mimeType?: string | null;
  size?: number | null;
  /** This file's idempotency key: a retry sends it again. */
  uploadKey?: string | null;
};

export type SlotWrite = (slot: ImageUpload | ((slot: ImageUpload) => ImageUpload)) => void;

let uploadSeq = 0;

export function nextUploadKey(): string {
  return `upload-${++uploadSeq}`;
}

/** A slot that never left the phone: the picker could not read the file. */
export function failedUpload(error: string): ImageUpload {
  return { key: nextUploadKey(), phase: "failed", fileName: "", localUri: null, fileId: null, progress: null, error };
}

/**
 * Start one upload, writing its slot through `write`. `stillCurrent` is asked
 * before every later write, so an answer for a form the client has since left
 * lands nowhere. Returns the handle, or null when the image was refused before
 * sending (over `maxMiB`).
 */
export function uploadImage({
  asset,
  purpose,
  maxMiB,
  write,
  stillCurrent,
  onSettled,
}: {
  asset: api.UploadAsset & { size?: number };
  purpose: string;
  maxMiB: number;
  write: SlotWrite;
  stillCurrent: () => boolean;
  onSettled?: (key: string) => void;
}): { key: string; handle: api.UploadHandle | null } {
  const key = nextUploadKey();
  const base: ImageUpload = {
    key,
    phase: "sending",
    fileName: asset.name,
    localUri: asset.uri,
    fileId: null,
    progress: 0,
    error: null,
    mimeType: asset.mimeType ?? null,
    size: asset.size ?? null,
    uploadKey: null,
  };
  if (asset.size != null && asset.size > maxMiB * 1024 * 1024) {
    // Nothing to send again: the same file would meet the same limit.
    write({ ...base, phase: "failed", progress: null, localUri: null, error: `This image is over ${maxMiB} MB. Send a screenshot rather than a full photo.` });
    return { key, handle: null };
  }
  write(base);
  return { key, handle: sendSlot(base, purpose, write, stillCurrent, onSettled) };
}

/**
 * Send a failed slot's file again: same picture, same idempotency key, no
 * picker. Null when the slot kept no file (the picker could not read it).
 */
export function retryImage({
  slot,
  purpose,
  write,
  stillCurrent,
  onSettled,
}: {
  slot: ImageUpload;
  purpose: string;
  write: SlotWrite;
  stillCurrent: () => boolean;
  onSettled?: (key: string) => void;
}): api.UploadHandle | null {
  if (slot.phase !== "failed" || !slot.localUri) return null;
  const next: ImageUpload = { ...slot, phase: "sending", progress: 0, error: null };
  write(next);
  return sendSlot(next, purpose, write, stillCurrent, onSettled);
}

function sendSlot(
  slot: ImageUpload,
  purpose: string,
  write: SlotWrite,
  stillCurrent: () => boolean,
  onSettled?: (key: string) => void,
): api.UploadHandle {
  const { key } = slot;
  const handle = startUpload(
    { uri: slot.localUri as string, name: slot.fileName, mimeType: slot.mimeType ?? null, size: slot.size ?? null },
    purpose,
    (fraction) => {
      if (stillCurrent()) write((current) => (current.key === key && current.phase === "sending" ? { ...current, progress: fraction } : current));
    },
    { idempotencyKey: slot.uploadKey },
  );
  write((current) => (current.key === key ? { ...current, uploadKey: handle.key } : current));
  handle.done
    .then((file) => {
      if (!stillCurrent()) return;
      write((current) => (current.key === key ? { ...current, phase: "stored", fileId: file.fileId, progress: 1 } : current));
    })
    .catch((error: unknown) => {
      if (!stillCurrent()) return;
      const cancelled = (error as { body?: { error?: unknown } | null } | null)?.body?.error === "upload_cancelled";
      if (cancelled) return;
      write((current) =>
        current.key === key
          ? { ...current, phase: "failed", progress: null, error: `${artworkErrorMessage(error)} GRIDGO takes JPEG, PNG or WebP images.` }
          : current,
      );
    })
    .finally(() => onSettled?.(key));
  return handle;
}

/** The ids of the slots that reached GRIDGO, in the order they were added. */
export function storedFileIds(slots: readonly ImageUpload[]): string[] {
  return slots.flatMap((slot) => (slot.phase === "stored" && slot.fileId ? [slot.fileId] : []));
}

/** Writes one slot into a list: a new slot is appended, an updater touches only its own key. */
export function writeSlot(slots: readonly ImageUpload[], key: string, next: ImageUpload | ((slot: ImageUpload) => ImageUpload)): ImageUpload[] {
  if (typeof next !== "function") {
    return slots.some((slot) => slot.key === next.key)
      ? slots.map((slot) => (slot.key === next.key ? next : slot))
      : [...slots, next];
  }
  return slots.map((slot) => (slot.key === key ? next(slot) : slot));
}
