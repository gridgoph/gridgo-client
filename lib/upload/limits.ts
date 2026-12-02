/**
 * How big a file each upload may be, said before a byte leaves the phone.
 *
 * Mirrored from gridgo-api `src/attachments.js` (`PURPOSE_POLICIES`) for the
 * purposes this app sends. GRIDGO stays the judge: its JSON `413
 * file_too_large` carries `maxBytes`, and that figure wins over this table
 * whenever the two disagree. The point of the table is the client's data and
 * time — a 150 MB file refused after it was sent is the worst answer an
 * upload can give.
 *
 * Sizes are counted in binary megabytes (MiB), as GRIDGO counts them, and
 * written "MB" on screen, as the rest of the app writes them.
 */

const MIB = 1024 * 1024;

/** Each purpose's limit in bytes. A purpose not listed is left to GRIDGO. */
export const UPLOAD_LIMIT_BYTES: Readonly<Record<string, number>> = Object.freeze({
  artwork: 200 * MIB,
  mockup: 20 * MIB,
  payment_proof: 15 * MIB,
  cash_repayment_proof: 15 * MIB,
  cash_remedy_qr: 5 * MIB,
  approval_signature: 2 * MIB,
  approval_sample_photo: 20 * MIB,
  refund_qr: 5 * MIB,
  refund_evidence: 15 * MIB,
  client_verification_document: 20 * MIB,
  client_shop_chat_attachment: 10 * MIB,
  support_chat_image: 15 * MIB,
  delivery_chat_image: 15 * MIB,
});

/** A Word file is unpacked and checked whole before storage, so it has a smaller limit. */
export const DOCX_LIMIT_BYTES = 16 * MIB;

/**
 * Express prepares every page itself, and GRIDGO's page preparation reads at
 * most 64 MB and 200 PDF pages (gridgo-api `docs/EXPRESS_API.md`, "Bounds").
 * A bigger file still stores as artwork; it just cannot go through Express.
 */
export const EXPRESS_LIMIT_BYTES = 64 * MIB;
export const EXPRESS_MAX_PAGES = 200;

/**
 * GRIDGO draws a picture of page 1 only from a PDF up to this size
 * (`PREVIEW_MAX_SOURCE`). Past it the original file is the only way to look.
 */
export const PREVIEW_SOURCE_LIMIT_BYTES = 64 * MIB;

/**
 * The public network in front of GRIDGO takes about 100 MB in one request
 * (gridgo-api#520). Only used to word its refusal: the purpose limit above
 * stays GRIDGO's, so a network that takes more needs no app release.
 */
export const NETWORK_SAFE_MIB = 95;

const DOCX_TYPE = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

export type SizedFile = { name?: string | null; mimeType?: string | null };

export function isDocxFile(file: SizedFile): boolean {
  if ((file.mimeType ?? "").toLowerCase().split(";")[0].trim() === DOCX_TYPE) return true;
  return /\.docx$/i.test(file.name ?? "");
}

/**
 * The most this file may weigh for this purpose, or null when the app does
 * not know (GRIDGO then decides). `ceiling` narrows it further — Express
 * passes its 64 MB.
 */
export function uploadLimitBytes(purpose: string, file: SizedFile, ceiling?: number | null): number | null {
  let limit: number | null = UPLOAD_LIMIT_BYTES[purpose] ?? null;
  if (purpose === "artwork" && isDocxFile(file)) limit = Math.min(limit ?? DOCX_LIMIT_BYTES, DOCX_LIMIT_BYTES);
  if (ceiling != null && ceiling > 0) limit = limit == null ? ceiling : Math.min(limit, ceiling);
  return limit;
}

/** "42 MB", "4.2 MB", "820 KB": one decimal only where it changes the reading. */
export function formatFileSize(bytes: number): string {
  if (bytes < MIB) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  const mib = bytes / MIB;
  if (mib < 10) {
    const tenth = Math.round(mib * 10) / 10;
    return `${Number.isInteger(tenth) ? tenth.toFixed(0) : tenth.toFixed(1)} MB`;
  }
  return `${Math.round(mib)} MB`;
}

/**
 * The sentence for a file over its limit, with both numbers.
 *
 * A file one byte over reads the same as the limit once rounded, and "This
 * file is 200 MB. The limit is 200 MB." reads like a bug, so that file is
 * "just over". With no size known, only the limit is said.
 */
export function tooLargeLine(bytes: number | null | undefined, limitBytes: number): string {
  const limit = formatFileSize(limitBytes);
  if (bytes == null || !(bytes > 0)) return `This file is over the ${limit} limit for this upload.`;
  const size = formatFileSize(bytes);
  const shown = size === limit ? `just over ${limit}` : size;
  return `This file is ${shown}. The limit for this upload is ${limit}.`;
}

/** Whether `bytes` is over `limit`. Exactly at the limit is allowed, as GRIDGO allows it. */
export function isOverLimit(bytes: number | null | undefined, limitBytes: number | null | undefined): boolean {
  return typeof bytes === "number" && limitBytes != null && bytes > limitBytes;
}
