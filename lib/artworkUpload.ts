/**
 * Artwork upload lifecycle.
 *
 * Transfer progress is not success. `POST /files` streams the bytes, and only
 * the `201` carrying a `fileId` proves MinIO holds the object and the record
 * is `ready` — so the bar reaching 100% moves the card into a distinct
 * "still saving" state rather than a tick. See `docs/STORAGE_API.md` in
 * gridgo-api for the contract these states mirror.
 */

import { ApiError, type ArtworkFileCheck, type DetectedArtwork, type StoredFile } from "@/lib/api";
import { isConnectionFailure } from "@/lib/connectionError";
import {
  DOCX_LIMIT_BYTES,
  EXPRESS_LIMIT_BYTES,
  NETWORK_SAFE_MIB,
  UPLOAD_LIMIT_BYTES,
  isOverLimit,
  tooLargeLine,
  uploadLimitBytes,
} from "@/lib/upload/limits";
import { uploadStageLine } from "@/lib/upload/policy";

export type ArtworkPhase =
  | "empty"
  /** Bytes are moving. `progress` is 0–1 when the platform reports it. */
  | "sending"
  /** Transfer finished; the server is still storing and verifying. */
  | "saving"
  /** The server returned a file id. The bytes are safe, not yet on a job. */
  | "stored"
  /** Binding the stored file to the order. */
  | "attaching"
  /** The order holds this file. */
  | "attached"
  | "failed";

export type ArtworkUploadState = {
  phase: ArtworkPhase;
  /** Name of the file the client picked, shown from the moment it is chosen. */
  fileName: string;
  /** Server-issued id. Only ever set from a `201` response. */
  fileId: string | null;
  /** 0–1 while sending; null when the platform gives no total. */
  progress: number | null;
  /** Bytes and detected format, once the server has told us. */
  size: number | null;
  contentType: string | null;
  /**
   * What the file says its own size and page count are.
   *
   * Read by GRIDGO from the uploaded bytes rather than by this phone: nothing
   * here can open a PDF, and the round trip that measured an image by
   * downloading it again told us pixels and nothing about paper.
   */
  detected: DetectedArtwork | null;
  /** What went wrong and what to do about it. */
  error: string | null;
  /**
   * GRIDGO's structural check of the bytes (gridgo-api#122). A `failed` file
   * is refused at checkout, so it never goes onto a line from here; one
   * already on a line from before is flagged to be replaced.
   */
  fileCheck?: ArtworkFileCheck | null;
  /**
   * Why the file was refused on this phone: `format` for a type the listing
   * does not take, `size` for a file over its limit (or empty). Nothing was
   * sent, so sending it again cannot help; only another file does.
   */
  refusal?: "format" | "size" | null;
  /** The picker's type for that refused file, so the card can tell a Word file. */
  refusedMimeType?: string | null;
};

/**
 * Why GRIDGO cannot use this file, or null when it can (or never said).
 * Ready means uploaded, not usable: a file can store fine and still be a PDF
 * with its end cut off.
 */
export function artworkCheckFailure(check: ArtworkFileCheck | null | undefined): string | null {
  if (check?.status !== "failed") return null;
  const reason = check.message?.trim();
  return `GRIDGO could not read this file properly.${reason ? ` ${reason}` : ""} Export it again and upload the new file.`;
}

/**
 * Fill in what the storage record already knows about a file on the line.
 *
 * Opening the artwork screen with only a file id used to leave size, format
 * and detection empty, so every check on this screen stood down.
 */
export function artworkStateFromStoredFile(
  file: StoredFile,
  prev: ArtworkUploadState,
): ArtworkUploadState {
  if (prev.fileId !== file.fileId) return prev;
  if (prev.phase !== "stored" && prev.phase !== "attached") return prev;
  return {
    ...prev,
    fileName: file.originalFilename || prev.fileName,
    size: file.size ?? prev.size,
    contentType: file.detectedContentType || prev.contentType,
    detected: file.detected ?? prev.detected,
    fileCheck: file.artworkCheck ?? prev.fileCheck ?? null,
  };
}

export const EMPTY_ARTWORK: ArtworkUploadState = {
  phase: "empty",
  fileName: "",
  fileId: null,
  progress: null,
  size: null,
  contentType: null,
  detected: null,
  error: null,
};

/** True while the client must not leave or re-pick. */
export function isArtworkBusy(state: ArtworkUploadState): boolean {
  return state.phase === "sending" || state.phase === "saving" || state.phase === "attaching";
}

/** The one line under the file name that says where the upload actually is. */
export function artworkStatusLine(state: ArtworkUploadState): string {
  switch (state.phase) {
    case "empty":
      return "No artwork chosen yet.";
    case "sending":
      return uploadStageLine("sending", state.progress);
    case "saving":
      // Every byte is out; GRIDGO is storing and reading it. Never "100%".
      return "Checking file… keep this screen open.";
    case "stored":
      return "Saved on the server. It goes onto the job when you send this request.";
    case "attaching":
      return "Attaching it to this job…";
    case "attached":
      return "Attached to this job.";
    case "failed":
      return state.error ?? "The upload did not finish.";
  }
}

export type ArtworkChip = {
  tone: "success" | "warning" | "error" | "info" | "neutral";
  label: string;
  icon: "circle-check" | "triangle-alert" | "circle-x" | "clock" | "square-pen";
};

/** Status is always icon + label + colour, readable with no colour at all. */
export function artworkChip(state: ArtworkUploadState): ArtworkChip {
  switch (state.phase) {
    case "empty":
      return { tone: "neutral", label: "No file", icon: "square-pen" };
    case "sending":
      return { tone: "info", label: "Sending", icon: "clock" };
    case "saving":
      return { tone: "info", label: "Checking", icon: "clock" };
    case "stored":
      return { tone: "success", label: "Uploaded", icon: "circle-check" };
    case "attaching":
      return { tone: "info", label: "Attaching", icon: "clock" };
    case "attached":
      return { tone: "success", label: "On this job", icon: "circle-check" };
    case "failed":
      return { tone: "error", label: "Upload failed", icon: "circle-x" };
  }
}

/** Purpose limits, mirrored from the contract so the app can say them first (`lib/upload/limits.ts`). */
export const ARTWORK_MAX_BYTES = UPLOAD_LIMIT_BYTES.artwork;
export const ARTWORK_ACCEPTED = "JPEG, PNG, WebP, PDF or Word document";

/** A Word file, as GRIDGO's storage API detects it (gridgo-api#198). */
export const DOCX_CONTENT_TYPE =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
/** Word files have their own, smaller limit: the whole package is checked before storage. */
export const DOCX_MAX_BYTES = DOCX_LIMIT_BYTES;
export const DOCX_MAX_MIB = DOCX_LIMIT_BYTES / 1024 / 1024;

/** A Word file, by detected type or, before the server has answered, by its name. */
export function isWordDocument(contentType?: string | null, fileName?: string | null): boolean {
  if (contentType?.toLowerCase().split(";")[0].trim() === DOCX_CONTENT_TYPE) return true;
  return !contentType && /\.docx$/i.test(fileName ?? "");
}

/**
 * Turn a storage-API failure into a sentence that names the problem and the
 * fix. Codes from the contract's error table never reach the screen.
 * `accepted` is what this product takes, where the caller knows it.
 */
export function artworkErrorMessage(error: unknown, accepted = ARTWORK_ACCEPTED): string {
  if (error instanceof ApiError) {
    const body = error.body as {
      error?: string;
      maxMiB?: number;
      maxBytes?: number;
      size?: number;
      purpose?: string;
      reason?: string;
    } | null;
    const raw = typeof body?.error === "string" ? body.error : "";
    // GRIDGO answers a wrong kind of file as `invalid_file_type` and puts the
    // precise cause in `reason` (`content_type_not_allowed`, …). Read on its
    // own, that code fell to "The upload did not finish. Pick the file and try
    // again", which sent people round the same refusal.
    const code = raw === "invalid_file_type" && typeof body?.reason === "string" && body.reason ? body.reason : raw;

    switch (code) {
      case "file_empty":
        return "That file is empty. Export it again and pick the new file.";
      case "filename_required":
        return "That file arrived without a name. Rename it in Files, then pick it again.";
      case "file_too_large":
        return fileTooLargeMessage(body ?? {});
      case "upload_proxy_too_large":
        return `GRIDGO's network turned this file away for its size before it arrived. Send a file under ${NETWORK_SAFE_MIB} MB, or share it as a design link instead.`;
      case "upload_in_progress":
        return "GRIDGO is still saving this file from your last try. Wait a moment, then try again — it will not be saved twice.";
      case "heic_not_supported":
        return "iPhone HEIC photos cannot be printed from. In Settings › Camera, choose Most Compatible, or export the image as JPEG first.";
      case "invalid_file_type":
      case "content_type_not_allowed":
      case "purpose_media_type_not_allowed":
      case "file_type_mismatch":
        return `Artwork has to be ${accepted}. Export it in one of those formats and pick it again.`;
      case "multipart_required":
      case "invalid_multipart":
      case "file_required":
        return "The file did not arrive intact. Pick it again.";
      case "upload_stalled":
        return "The connection stopped while sending. Your file is kept — try again.";
      case "upload_timeout":
        return "GRIDGO took too long to answer. Your file is kept — try again.";
      case "upload_unconfirmed":
        return "Sent, but GRIDGO did not confirm it in time. Your file is kept — try again and it will not be saved twice.";
      case "minio_unavailable":
        return "File storage is offline right now. Your job details are safe — try the upload again in a moment.";
      case "storage_object_missing":
      case "storage_object_mismatch":
      case "file_metadata_invalid":
      case "file_not_ready":
        return "The server could not confirm that file. Upload it again.";
      case "file_not_found":
        return "That file is no longer on the server. Pick it and upload again.";
      case "order_not_found":
        return "This job was not found. Open it again from Orders.";
      case "forbidden":
        return "You cannot attach artwork to this job. Open one of your own orders.";
      case "unauthorized":
        return "GRIDGO could not confirm your sign-in just now. Upload the file again in a moment.";
      default:
        if (error.status >= 500) {
          return "The server had a problem storing that file. Try the upload again.";
        }
        return "The upload did not finish. Pick the file and try again.";
    }
  }

  if (isConnectionFailure(error) || (error instanceof Error && /timeout/i.test(error.message))) {
    return "The connection dropped before the file finished sending. Check your signal and try again.";
  }

  return "The upload did not finish. Pick the file and try again.";
}

/** Storage answers that mean "this kind of file": the same file is refused again, only another helps. */
const WRONG_TYPE_CODES = new Set([
  "invalid_file_type",
  "content_type_not_allowed",
  "purpose_media_type_not_allowed",
  "file_type_mismatch",
  "heic_not_supported",
]);

/**
 * Whether GRIDGO refused the file for its kind, and whether it was an iPhone
 * HEIC photo (which has its own way out). Reads `error` and its `reason`.
 */
export function wrongTypeRefusal(error: unknown): { heic: boolean } | null {
  const body = (error as { body?: { error?: unknown; reason?: unknown } | null } | null)?.body;
  const codes = [body?.error, body?.reason].filter((code): code is string => typeof code === "string");
  if (!codes.some((code) => WRONG_TYPE_CODES.has(code))) return null;
  return { heic: codes.includes("heic_not_supported") };
}

/**
 * "This file is 42 MB. The limit for this upload is 20 MB." and what to do,
 * from a refusal made on this phone or GRIDGO's JSON `413` (its `maxBytes`
 * wins; `maxMiB` is the older field).
 */
export function fileTooLargeMessage(body: {
  maxBytes?: number;
  maxMiB?: number;
  size?: number;
  purpose?: string;
}): string {
  const limit =
    typeof body.maxBytes === "number" && body.maxBytes > 0
      ? body.maxBytes
      : typeof body.maxMiB === "number" && body.maxMiB > 0
        ? body.maxMiB * 1024 * 1024
        : ARTWORK_MAX_BYTES;
  const purpose = body.purpose ?? "artwork";
  const fix =
    purpose !== "artwork"
      ? "Choose a smaller photo, or take a screenshot of it, then try again."
      : limit <= DOCX_MAX_BYTES
        ? "Save it as a PDF, or make the pictures in it smaller, then choose it again."
        : limit <= EXPRESS_LIMIT_BYTES
          ? "Save a smaller copy, or split it into parts, then choose it again."
          : "Flatten the layers or export at a lower resolution, then choose it again.";
  return `${tooLargeLine(body.size, limit)} ${fix}`;
}

/**
 * The file is stored on GRIDGO but binding it to the job failed. Never the
 * upload's "connection dropped before the file finished sending": every byte
 * arrived, and Try again only attaches.
 */
export function attachErrorMessage(error: unknown): string {
  if (error instanceof ApiError && error.status > 0 && error.status < 500) return artworkErrorMessage(error);
  return "Your file is saved on GRIDGO but did not go onto this job yet. Check your signal and try again — it will not be sent twice.";
}

/**
 * The name the picker gave us, or a usable default.
 * iOS sometimes hands back an asset with no name at all.
 */
export function normalizeFileName(name: string | null | undefined): string {
  const trimmed = (name ?? "").trim();
  return trimmed || "artwork";
}


/** Millimetres from the thousandths the platform stores. */
function mm(milli: number): number {
  return Math.round(milli / 100) / 10;
}

/**
 * What GRIDGO read, in one line a client can check at a glance.
 *
 * The point is verification, not decoration: a person who exported the wrong
 * artboard finds out here, before paying, from the file itself. So it leads
 * with the name they would recognise — "A4" — and falls back to the
 * measurement when the size has no name.
 *
 * Null when the file said nothing. A screen must then ask rather than showing
 * an empty confident sentence.
 */
export function detectedSummary(detected: DetectedArtwork | null): string | null {
  if (!detected) return null;

  const parts: string[] = [];
  if (detected.pageSize) {
    // Orientation only where it distinguishes something. "A4 square" is not a
    // thing, and saying "A4 portrait" for every upright page is noise.
    parts.push(
      detected.orientation === "landscape" ? `${detected.pageSize} landscape` : detected.pageSize,
    );
  } else if (detected.widthMilli && detected.heightMilli && detected.kind !== "raster") {
    parts.push(`${mm(detected.widthMilli)} × ${mm(detected.heightMilli)} mm`);
  } else if (detected.pixelWidth && detected.pixelHeight) {
    // An image's millimetres are only its header's density, and a print file
    // still saying "72 DPI" would read as a 875 mm poster. Its pixels are what
    // the size note beside this compares (lib/artworkSize.ts).
    // Pixels are also the honest answer when no density was declared, and
    // saying so is what stops a client assuming GRIDGO knows the printed size.
    parts.push(`${detected.pixelWidth} × ${detected.pixelHeight} pixels`);
  }

  if (detected.pageCount && detected.pageCount > 1) {
    parts.push(`${detected.pageCount} pages`);
  }

  return parts.length ? parts.join(" · ") : null;
}

/**
 * The proportions to judge a size mismatch against.
 *
 * Physical size first: it is what gets printed. Pixels are the fallback, and
 * for a ratio they are just as good — a 2:3 image is 2:3 at any density.
 */
export function detectedProportions(
  detected: DetectedArtwork | null,
): { width: number; height: number } | null {
  if (!detected) return null;
  if (detected.widthMilli && detected.heightMilli) {
    return { width: detected.widthMilli, height: detected.heightMilli };
  }
  if (detected.pixelWidth && detected.pixelHeight) {
    return { width: detected.pixelWidth, height: detected.pixelHeight };
  }
  return null;
}

/**
 * How many pages a per-page listing should start at.
 *
 * A ten-page PDF priced by the page is ten, and making the client count their
 * own document is the exact work the upload already did. Only a PDF or a Word
 * file answers: an image is one page and does not need saying, and a file that would not
 * state a count leaves the stepper where it was.
 */
export function detectedPageQuantity(detected: DetectedArtwork | null): number | null {
  if (detected?.kind !== "pdf" && detected?.kind !== "document") return null;
  const pages = detected.pageCount;
  return pages && pages > 0 ? pages : null;
}


/**
 * The page count to write onto a per-page line from the file itself.
 *
 * Detection is the source of truth the first time the file lands: a 30-page
 * PDF priced by the page is 30, and leaving the line at one is how a client
 * pays for a thirtieth of their own document. Null when this listing is not
 * billed by the page, or the file would not say how many pages it has — we
 * never invent a count, and we never write pages onto a per-unit or per-area
 * job just because the artwork happens to be a PDF.
 */
export function applyDetectedPages(
  detected: DetectedArtwork | null,
  pricingUnit: string | null | undefined,
): number | null {
  if (pricingUnit !== "per_page") return null;
  return detectedPageQuantity(detected);
}

/**
 * The offer to take the page count from the file itself.
 *
 * Auto-apply writes the detected count when the file lands. This offer is
 * what remains after that: a client who then changed the line to two pages
 * of a ten-page file can take the file's figure back, and a count that
 * failed to save still has a way onto the line.
 *
 * Null when there is nothing to offer — another pricing unit, no page count,
 * or a page count the line already carries.
 */
export function pageCountOffer(
  detected: DetectedArtwork | null,
  pricingUnit: string | null | undefined,
  currentPages: number | null | undefined,
): { pages: number; message: string } | null {
  if (pricingUnit !== "per_page") return null;
  const pages = detectedPageQuantity(detected);
  if (!pages || pages === currentPages) return null;
  const has = currentPages
    ? `This order is set to ${currentPages} ${currentPages === 1 ? "page" : "pages"}.`
    : "This order has no page count yet.";
  return { pages, message: `Your file has ${pages} pages. ${has}` };
}

/** Shown when a per-page PDF would not say how many pages it has. */
export const UNREADABLE_PAGE_COUNT =
  "GRIDGO could not read the page count; enter pages";

/**
 * Whether a per-page line may leave artwork for checkout.
 *
 * A file we could count is already being written onto the line. A PDF we
 * could not count, with no pages on the line, is the one case that must not
 * proceed — the price would be a guess, and a guess of one page is how a
 * thesis is billed as a flyer.
 *
 * Null when checkout is allowed. The sentence when it is not.
 */
export function missingPageCountMessage(
  detected: DetectedArtwork | null,
  pricingUnit: string | null | undefined,
  currentPages: number | null | undefined,
  contentType?: string | null,
): string | null {
  if (pricingUnit !== "per_page") return null;
  if (Number.isSafeInteger(currentPages) && (currentPages as number) >= 1) return null;
  const pdf = detected?.kind === "pdf" || contentType === "application/pdf";
  if (!pdf) return null;
  if (detectedPageQuantity(detected)) return null;
  return UNREADABLE_PAGE_COUNT;
}

/**
 * Whether the client types this file's page total.
 *
 * Word saves a page count inside the file, but not always, and it is only a
 * cache of the last layout. When a per-page Word file came without one, GRIDGO
 * takes the client's total (`measurement.pages`) and prices pages, ranges and
 * copies from it exactly as it would a counted PDF. A counted file, a PDF, an
 * image and a file not yet read never ask: a count GRIDGO read always wins.
 */
export function needsManualPageTotal(
  detected: DetectedArtwork | null | undefined,
  contentType: string | null | undefined,
  pricingUnit: string | null | undefined,
): boolean {
  if (pricingUnit !== "per_page") return false;
  if (!isWordDocument(contentType)) return false;
  return detectedPageQuantity(detected ?? null) == null;
}

/** A file the picker handed back, before any byte has moved. */
export type PickedArtwork = { name: string; mimeType?: string | null; size?: number | null };

/** The listing's own narrowing of the picker (see `FormatGuard` in `hooks/useArtworkUpload`). */
export type ArtworkFormatCheck = {
  check: (fileName: string, mimeType?: string | null) => boolean;
  rejection: (fileName: string, mimeType?: string | null) => string;
  /** "JPEG, PDF or PNG": this product's own list, for a file GRIDGO refuses after the upload. */
  accepted?: string;
};

/**
 * Why a picked file is refused on this phone, or null to send it.
 *
 * Some pickers ignore the type filter, so the choice is checked here too, in
 * the shop's own words; and the size limits are said before a client spends
 * their data on an upload GRIDGO would refuse.
 */
export function artworkPickRefusal(
  picked: PickedArtwork,
  guard?: ArtworkFormatCheck,
  /** A stricter limit than artwork's own (Express takes 64 MB). */
  ceiling?: number | null,
): Pick<ArtworkUploadState, "error" | "refusal" | "refusedMimeType"> | null {
  const name = normalizeFileName(picked.name);
  if (guard && !guard.check(name, picked.mimeType ?? null)) {
    return {
      error: guard.rejection(name, picked.mimeType ?? null),
      refusal: "format",
      refusedMimeType: picked.mimeType ?? null,
    };
  }
  if (picked.size === 0) {
    return { error: "That file is empty. Export it again and choose the new file.", refusal: "size" };
  }
  const limit = uploadLimitBytes("artwork", { name, mimeType: picked.mimeType }, ceiling);
  if (isOverLimit(picked.size, limit) && limit != null) {
    return {
      error: fileTooLargeMessage({ maxBytes: limit, size: picked.size ?? undefined, purpose: "artwork" }),
      refusal: "size",
    };
  }
  return null;
}
