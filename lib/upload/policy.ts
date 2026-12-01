/**
 * The rules every client upload follows, kept pure so they can be tested.
 *
 * An upload is four honest stages: preparing (a big photo is made smaller on
 * the phone), sending (bytes leaving, with a percentage), checking (every byte
 * is sent and GRIDGO is storing and reading the file) and ready (GRIDGO
 * answered with a file id). The bar reaching the end is never success, and is
 * never shown as "100%": it is the moment the wait moves from the phone to
 * GRIDGO. See gridgo-api `docs/STORAGE_API.md`.
 */

/** No progress for this long while bytes are still going: the line is dead. */
export const UPLOAD_STALL_MS = 30_000;

/** Checking this long earns a calmer line ("Still checking…"), never a failure. */
export const UPLOAD_SLOW_CHECK_MS = 45_000;

/** The shortest whole-request budget, however small the file. */
const UPLOAD_MIN_TOTAL_MS = 90_000;
/** A slow mobile uplink, in bytes a second. */
const UPLOAD_SLOW_LINK_BYTES_PER_SECOND = 32 * 1024;

/**
 * How long one upload may take from send to answer: at least 90 s, longer for
 * a big file on a slow line. A file with no known size gets the floor.
 */
export function uploadTotalTimeoutMs(bytes: number | null | undefined): number {
  if (!bytes || bytes <= 0) return UPLOAD_MIN_TOTAL_MS;
  const transfer = Math.ceil((bytes / UPLOAD_SLOW_LINK_BYTES_PER_SECOND) * 1000 * 1.5);
  return Math.max(UPLOAD_MIN_TOTAL_MS, transfer);
}

export type UploadStage = "preparing" | "sending" | "checking";

/**
 * Where a running upload is, from the last progress the transport reported.
 * Everything sent means GRIDGO is checking it; a platform that never reports
 * a total stays "sending" until the answer.
 */
export function uploadStage(progress: number | null | undefined, preparing = false): UploadStage {
  if (preparing) return "preparing";
  return progress != null && progress >= 1 ? "checking" : "sending";
}

/**
 * The one line under a running upload. Never "100%": once the bytes are sent
 * the line says what GRIDGO is doing instead.
 */
export function uploadStageLine(
  stage: UploadStage,
  progress: number | null | undefined,
  { slow = false, noun = "file" }: { slow?: boolean; noun?: string } = {},
): string {
  switch (stage) {
    case "preparing":
      return `Preparing ${noun}…`;
    case "checking":
      return slow ? "Still checking… this can take a moment" : `Checking ${noun}…`;
    case "sending": {
      if (progress == null) return "Sending…";
      // Rounding can reach 100 before the last byte is out; hold it at 99.
      const percent = Math.min(99, Math.max(0, Math.floor(progress * 100)));
      return `Sending · ${percent}%`;
    }
  }
}

/**
 * Photo uploads made smaller on the phone before sending: a long edge of
 * 2048 px at JPEG 0.8 keeps a receipt, a QR or a document page readable and
 * turns a 3–5 MB camera photo into roughly half a megabyte. Verification
 * papers keep more pixels for small print.
 *
 * Artwork is never touched: it is what gets printed, and the shop needs every
 * pixel the client sent. Signatures stay PNG.
 */
const PHOTO_PURPOSES: Record<string, number> = {
  payment_proof: 2048,
  cash_repayment_proof: 2048,
  refund_qr: 2048,
  refund_evidence: 2048,
  approval_sample_photo: 2048,
  support_chat_image: 2048,
  delivery_chat_image: 2048,
  client_shop_chat_attachment: 2048,
  client_verification_document: 2560,
};

export const PHOTO_JPEG_QUALITY = 0.8;

/**
 * A photo under this size is sent as it is. Re-encoding a small picture costs
 * more time on the phone than it saves on the line, and nothing may be slower
 * than it was.
 */
export const COMPRESS_MIN_BYTES = 1_000_000;

const COMPRESSIBLE_TYPES = /^image\/(jpeg|jpg|png|heic|heif|webp)$/i;
const COMPRESSIBLE_NAMES = /\.(jpe?g|png|heic|heif|webp)$/i;

export type PhotoPlan = { longEdge: number; quality: number };

/**
 * How to shrink this file before sending, or null to send it as picked.
 * HEIC is always re-encoded (GRIDGO refuses it); anything else only when it is
 * big enough for the saving to matter.
 */
export function photoPlan(
  purpose: string,
  file: { mimeType?: string | null; name?: string | null; size?: number | null },
): PhotoPlan | null {
  const longEdge = PHOTO_PURPOSES[purpose];
  if (!longEdge) return null;
  const type = (file.mimeType ?? "").toLowerCase();
  const isImage = type ? COMPRESSIBLE_TYPES.test(type) : COMPRESSIBLE_NAMES.test(file.name ?? "");
  if (!isImage) return null;
  const heic = /heic|heif/.test(type) || /\.(heic|heif)$/i.test(file.name ?? "");
  if (!heic && (file.size == null || file.size < COMPRESS_MIN_BYTES)) return null;
  return { longEdge, quality: PHOTO_JPEG_QUALITY };
}

/** The resize for an image of this shape, or null when it is already small enough. */
export function resizeTarget(
  width: number,
  height: number,
  longEdge: number,
): { width: number } | { height: number } | null {
  if (!(width > 0 && height > 0)) return null;
  if (Math.max(width, height) <= longEdge) return null;
  return width >= height ? { width: longEdge } : { height: longEdge };
}

/** The picked name with a `.jpg` ending, once the bytes are JPEG. */
export function jpegName(name: string): string {
  const base = name.replace(/\.(jpe?g|png|heic|heif|webp)$/i, "");
  return `${base || "photo"}.jpg`;
}
