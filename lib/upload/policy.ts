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

/**
 * No progress for this long while bytes are still going: the line is dead.
 *
 * A phone's uplink pauses — a lift, a handover between towers — and a 30 MB
 * file on a busy mobile network can sit for longer than a small one ever
 * would. 45 s rides out those pauses; a line that is really gone still ends
 * well before a client gives up on it.
 */
export const UPLOAD_STALL_MS = 45_000;

/**
 * Every byte is out and GRIDGO is storing and reading the file. The network
 * in front of GRIDGO gives up on an answer after 125 s and says so with a
 * 524 (gridgo-api#520), so the app waits a little longer than that to hear
 * it, then says it did not get a confirmation — the file may well be stored,
 * and Try again with the same key returns it without storing it twice.
 */
export const UPLOAD_CHECK_MS = 150_000;

/** Checking this long earns a calmer line ("Still checking…"), never a failure. */
export const UPLOAD_SLOW_CHECK_MS = 45_000;

/** The shortest transfer budget, however small the file. */
const UPLOAD_MIN_TOTAL_MS = 90_000;
/** A slow mobile uplink, in bytes a second. */
const UPLOAD_SLOW_LINK_BYTES_PER_SECOND = 32 * 1024;

/**
 * How long the bytes may take to leave the phone: at least 90 s, longer for a
 * big file on a slow line (a 200 MB artwork gets hours, not minutes — the
 * stall clock is what ends a dead line). A file whose size nobody could tell
 * gets the budget of the largest file the upload allows, so a big file is
 * never cut off for the picker not saying how big it was.
 */
export function uploadTotalTimeoutMs(bytes: number | null | undefined, limitBytes?: number | null): number {
  const size = bytes && bytes > 0 ? bytes : limitBytes && limitBytes > 0 ? limitBytes : 0;
  if (!size) return UPLOAD_MIN_TOTAL_MS;
  const transfer = Math.ceil((size / UPLOAD_SLOW_LINK_BYTES_PER_SECOND) * 1000 * 1.5);
  return Math.max(UPLOAD_MIN_TOTAL_MS, transfer);
}

/**
 * How long to wait before asking again about an upload GRIDGO is still
 * finishing (`409 upload_in_progress`). Its `Retry-After` is the floor; each
 * ask sends the file again, so the wait grows rather than hammering.
 */
export function uploadInProgressWaitMs(retryAfterSeconds: number | null | undefined, attempt: number): number {
  const floor = retryAfterSeconds && retryAfterSeconds > 0 ? Math.min(retryAfterSeconds, 60) * 1000 : 1000;
  const backoff = [2_000, 5_000, 10_000][attempt] ?? 10_000;
  return Math.max(floor, backoff);
}

/** At most this many asks while GRIDGO finishes an earlier try of the same file. */
export const UPLOAD_IN_PROGRESS_TRIES = 3;

/** Said once checking passes {@link UPLOAD_SLOW_CHECK_MS}: a big file takes GRIDGO up to two minutes. */
export const SLOW_CHECK_LINE = "Still checking… big files can take up to 2 minutes";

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
      return slow ? SLOW_CHECK_LINE : `Checking ${noun}…`;
    case "sending": {
      if (progress == null) return "Sending…";
      // Rounding can reach 100 before the last byte is out; hold it at 99.
      const percent = Math.min(99, Math.max(0, Math.floor(progress * 100)));
      return `Sending · ${percent}%`;
    }
  }
}

/**
 * The words a screen reader hears when an upload changes phase: the stage,
 * never its percentage (the line on screen carries that).
 */
export function uploadPhaseWords(
  stage: UploadStage,
  { slow = false, noun = "file" }: { slow?: boolean; noun?: string } = {},
): string {
  if (stage === "sending") return `Sending ${noun}`;
  return uploadStageLine(stage, null, { slow, noun });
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
