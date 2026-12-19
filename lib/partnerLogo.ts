/**
 * Organization logo picking, square crop geometry, resize and compression
 * (`gridgo-client#713`).
 *
 * `gridgo-api` (`POST /files`, `purpose=organization_logo`) accepts a
 * single-frame square JPEG, PNG or WebP up to 5 MiB and 4096 × 4096 pixels
 * (16,777,216 px) and stores a 512 × 512 WebP. Instead of refusing big or
 * non-square photos, we let the officer frame a square crop, scale it into
 * 512–4096 px per side, and compress it under 5 MiB before upload.
 */

import { Image, Platform } from "react-native";

import type { UploadAsset } from "@/lib/api";
import { normalizeFileName } from "@/lib/artworkUpload";
import { getImageManipulatorNative, getImagePickerNative } from "@/lib/nativeModules";
import { pickImage } from "@/lib/pickImage";
import { measureFileSize } from "@/lib/upload/fileSize";

export const LOGO_MIN_SIDE = 512;
export const LOGO_MAX_SIDE = 4096;
/** 2× the server's 512 px storage target: crisp, within 512–4096, fast on mobile data. */
export const LOGO_EXPORT_MAX_SIDE = 1024;
export const LOGO_MAX_BYTES = 5 * 1024 * 1024;
export const LOGO_MAX_ZOOM_CAP = 8;

export const LOGO_CARD_GUIDE =
  "At least 512 px on each side. You can crop it to a square before upload. Shows on member chips, My orgs, member cards and checkout.";

export const LOGO_NOT_IMAGE =
  "This file is not a supported image. Pick a JPEG, PNG or WebP photo instead.";

export const LOGO_TOO_SMALL =
  "This image is too small. Pick a photo at least 512 pixels wide and tall.";

export const LOGO_TOO_LARGE_AFTER_COMPRESS =
  "This logo is still over 5 MB after compressing. Pick a simpler JPEG, PNG or WebP photo.";

export const LOGO_SERVER_REFUSED =
  "GRIDGO could not use this image. Pick a JPEG, PNG or WebP photo at least 512 pixels wide and tall.";

export const LOGO_CROP_NEEDS_REBUILD =
  "Cropping logos needs a newer GRIDGO app on this phone. Update the app, or pick a square image (512 to 4096 px, up to 5 MB).";

export const LOGO_LIBRARY_REFUSED =
  "The photo library did not open. Try again, and check GRIDGO has access to your photos.";

export type PickedLogoAsset = UploadAsset & {
  size?: number | null;
  width?: number | null;
  height?: number | null;
};

export type LogoCandidate = {
  asset: PickedLogoAsset;
  width: number;
  height: number;
};

export type LogoCropTransform = {
  zoom: number;
  offsetX: number;
  offsetY: number;
};

export type LogoCropRect = {
  originX: number;
  originY: number;
  width: number;
  height: number;
};

export type LogoExportFormat = "png" | "jpeg";

export type LogoExportStep = {
  side: number;
  format: LogoExportFormat;
  quality: number;
};

export type EncodedLogoStep = {
  uri: string;
  width: number;
  height: number;
  size: number | null;
  mimeType: string;
  file?: Blob;
  revoke?: () => void;
};

export type LogoStepEncoder = (
  candidate: LogoCandidate,
  crop: LogoCropRect,
  step: LogoExportStep,
) => Promise<EncodedLogoStep>;

export type ExportLogoOutcome =
  | { asset: PickedLogoAsset; width: number; height: number; revoke?: () => void }
  | { error: string };

const RASTER_MIMES = /^image\/(jpeg|jpg|png|webp|heic|heif|bmp)$/i;
const RASTER_EXTS = /\.(jpe?g|png|webp|heic|heif|bmp)$/i;
const SERVER_DIRECT_MIMES = /^image\/(jpeg|jpg|png|webp)$/i;
const SERVER_DIRECT_EXTS = /\.(jpe?g|png|webp)$/i;
const ALPHA_MIMES = /^image\/(png|webp)$/i;
const ALPHA_EXTS = /\.(png|webp)$/i;

function normalizedMime(mimeType?: string | null): string {
  return (mimeType ?? "").toLowerCase().split(";")[0].trim();
}

/** Whether a picked file is a raster photo/logo we can decode and crop. */
export function isSupportedLogoImage(file: { mimeType?: string | null; name?: string | null }): boolean {
  const mime = normalizedMime(file.mimeType);
  if (mime) return RASTER_MIMES.test(mime);
  const name = (file.name ?? "").trim();
  if (!name || !name.includes(".")) return true;
  return RASTER_EXTS.test(name);
}

/** Reject only images that cannot be cropped cleanly to >= 512 × 512. */
export function validateLogoDimensions(
  width: number,
  height: number,
): { ok: true; width: number; height: number } | { ok: false; reason: "not_image" | "too_small"; message: string } {
  if (!(Number.isFinite(width) && Number.isFinite(height) && width > 0 && height > 0)) {
    return { ok: false, reason: "not_image", message: LOGO_NOT_IMAGE };
  }
  if (Math.min(width, height) < LOGO_MIN_SIDE) {
    return { ok: false, reason: "too_small", message: LOGO_TOO_SMALL };
  }
  return { ok: true, width, height };
}

/** Highest zoom that still keeps at least 512 source pixels per cropped side. */
export function maxLogoZoom(imageWidth: number, imageHeight: number): number {
  const shortSide = Math.min(imageWidth, imageHeight);
  if (!(Number.isFinite(shortSide) && shortSide > 0)) return 1;
  return Math.max(1, Math.min(LOGO_MAX_ZOOM_CAP, shortSide / LOGO_MIN_SIDE));
}

/** Base (1× zoom) display dimensions that cover a square viewport edge-to-edge. */
export function logoBaseDisplay(
  imageWidth: number,
  imageHeight: number,
  viewportSize: number,
): { width: number; height: number; baseScale: number } {
  const shortSide = Math.min(imageWidth, imageHeight);
  const baseScale = shortSide > 0 ? viewportSize / shortSide : 1;
  return {
    width: imageWidth * baseScale,
    height: imageHeight * baseScale,
    baseScale,
  };
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** Clamp zoom and pan offsets so the image always covers the square viewport. */
export function clampLogoTransform(
  imageWidth: number,
  imageHeight: number,
  viewportSize: number,
  transform: LogoCropTransform,
): LogoCropTransform {
  const zoom = clamp(
    Number.isFinite(transform.zoom) ? transform.zoom : 1,
    1,
    maxLogoZoom(imageWidth, imageHeight),
  );
  const base = logoBaseDisplay(imageWidth, imageHeight, viewportSize);
  const maxOffsetX = Math.max(0, (base.width * zoom - viewportSize) / 2);
  const maxOffsetY = Math.max(0, (base.height * zoom - viewportSize) / 2);
  return {
    zoom,
    offsetX: clamp(Number.isFinite(transform.offsetX) ? transform.offsetX : 0, -maxOffsetX, maxOffsetX),
    offsetY: clamp(Number.isFinite(transform.offsetY) ? transform.offsetY : 0, -maxOffsetY, maxOffsetY),
  };
}

/** Scale pan offsets with zoom so the center of the crop stays fixed. */
export function zoomLogoTransform(
  imageWidth: number,
  imageHeight: number,
  viewportSize: number,
  current: LogoCropTransform,
  nextZoom: number,
): LogoCropTransform {
  const safeCurrent = clampLogoTransform(imageWidth, imageHeight, viewportSize, current);
  const targetZoom = clamp(nextZoom, 1, maxLogoZoom(imageWidth, imageHeight));
  const ratio = targetZoom / safeCurrent.zoom;
  return clampLogoTransform(imageWidth, imageHeight, viewportSize, {
    zoom: targetZoom,
    offsetX: safeCurrent.offsetX * ratio,
    offsetY: safeCurrent.offsetY * ratio,
  });
}

/**
 * Convert viewport pan/zoom into an exact integer square crop rect strictly
 * inside `[0, imageWidth] × [0, imageHeight]`.
 */
export function logoCropRect(
  imageWidth: number,
  imageHeight: number,
  viewportSize: number,
  transform: LogoCropTransform,
): LogoCropRect {
  const imgW = Math.max(1, Math.floor(imageWidth));
  const imgH = Math.max(1, Math.floor(imageHeight));
  const maxPossibleSide = Math.min(imgW, imgH);
  const safe = clampLogoTransform(imgW, imgH, viewportSize, transform);
  const base = logoBaseDisplay(imgW, imgH, viewportSize);
  const scale = base.baseScale * safe.zoom;
  const displayedW = base.width * safe.zoom;
  const displayedH = base.height * safe.zoom;
  const imgLeft = (viewportSize - displayedW) / 2 + safe.offsetX;
  const imgTop = (viewportSize - displayedH) / 2 + safe.offsetY;

  const rawSide = viewportSize / scale;
  const minSide = Math.min(LOGO_MIN_SIDE, maxPossibleSide);
  const side = clamp(Math.round(rawSide), minSide, maxPossibleSide);
  const originX = clamp(Math.round(-imgLeft / scale), 0, imgW - side);
  const originY = clamp(Math.round(-imgTop / scale), 0, imgH - side);

  return { originX, originY, width: side, height: side };
}

/** Output square side clamped into the allowed 512..4096 range (capped at 1024). */
export function targetLogoSide(cropSide: number): number {
  const rounded = Math.round(cropSide);
  return clamp(rounded, LOGO_MIN_SIDE, LOGO_EXPORT_MAX_SIDE);
}

/** Prefer PNG when the picked logo may carry alpha transparency. */
export function prefersPngLogo(file: { mimeType?: string | null; name?: string | null }): boolean {
  const mime = normalizedMime(file.mimeType);
  if (mime) return ALPHA_MIMES.test(mime);
  return ALPHA_EXTS.test(file.name ?? "");
}

/**
 * Ordered resize + compression ladder. Every step produces an exact square in
 * `[512, 4096]` that `gridgo-api` accepts, stepping down until under 5 MiB.
 */
export function logoExportSteps(
  cropSide: number,
  file: { mimeType?: string | null; name?: string | null },
): LogoExportStep[] {
  const target = targetLogoSide(cropSide);
  const steps: LogoExportStep[] = [];
  if (prefersPngLogo(file)) {
    steps.push({ side: target, format: "png", quality: 1 });
    if (target > LOGO_MIN_SIDE) {
      steps.push({ side: LOGO_MIN_SIDE, format: "png", quality: 1 });
    }
  }
  steps.push(
    { side: target, format: "jpeg", quality: 0.88 },
    { side: target, format: "jpeg", quality: 0.76 },
    { side: target, format: "jpeg", quality: 0.62 },
  );
  if (target > 768) {
    steps.push({ side: 768, format: "jpeg", quality: 0.55 });
  }
  steps.push(
    { side: LOGO_MIN_SIDE, format: "jpeg", quality: 0.5 },
    { side: LOGO_MIN_SIDE, format: "jpeg", quality: 0.35 },
  );
  return steps;
}

export function logoOutputName(name: string, format: LogoExportFormat): string {
  const ext = format === "png" ? "png" : "jpg";
  const base = (name || "logo").replace(/\.[a-z0-9]+$/i, "");
  return `${base || "logo"}.${ext}`;
}

/** Fallback check for an older native binary that does not ship `ExpoImageManipulator`. */
export function isAlreadyValidSquareLogo(
  asset: PickedLogoAsset,
  width: number,
  height: number,
): boolean {
  if (width !== height || width < LOGO_MIN_SIDE || width > LOGO_MAX_SIDE) return false;
  if (asset.size != null && asset.size > LOGO_MAX_BYTES) return false;
  const mime = normalizedMime(asset.mimeType);
  if (mime) return SERVER_DIRECT_MIMES.test(mime);
  return SERVER_DIRECT_EXTS.test(asset.name ?? "");
}

function isNativePickerMissing(error: unknown): boolean {
  const code = (error as { code?: unknown } | null)?.code;
  if (code === "ERR_UNAVAILABLE") return true;
  const message = error instanceof Error ? error.message : String(error);
  return /cannot find native module|ExponentImagePicker|not available|UnavailabilityError/i.test(message);
}

/**
 * Pick one logo image. Prefers the system photo library on Android/iOS (so
 * phone photos and iOS HEIC images are easy to pick without broad storage
 * permissions) and falls back to `pickImage()` on web or older binaries.
 */
export async function pickLogoSource(): Promise<{ asset: PickedLogoAsset } | { error: string } | null> {
  const picker = getImagePickerNative();
  if (picker && typeof picker.launchImageLibraryAsync === "function") {
    try {
      const result = await picker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        allowsEditing: false,
        quality: 1,
        preferredAssetRepresentationMode: "compatible" as never,
      });
      if (result.canceled) return null;
      const picked = result.assets?.[0];
      if (!picked?.uri) return { error: LOGO_NOT_IMAGE };
      return {
        asset: {
          uri: picked.uri,
          name: normalizeFileName(picked.fileName ?? "logo.jpg"),
          mimeType: picked.mimeType ?? null,
          size: typeof picked.fileSize === "number" ? picked.fileSize : undefined,
          width: picked.width > 0 ? picked.width : undefined,
          height: picked.height > 0 ? picked.height : undefined,
        },
      };
    } catch (error) {
      if (!isNativePickerMissing(error)) {
        return { error: LOGO_LIBRARY_REFUSED };
      }
    }
  }
  return pickImage(LOGO_NOT_IMAGE);
}

/** Read pixel dimensions via RN's callback overload (works on web, native and Jest). */
export function measureLogoImage(uri: string): Promise<{ width: number; height: number } | null> {
  return new Promise((resolve) => {
    Image.getSize(
      uri,
      (width, height) => resolve({ width, height }),
      () => resolve(null),
    );
  });
}

/** Validate picked file type and minimum short side before opening the cropper. */
export async function preparePickedLogo(
  asset: PickedLogoAsset,
): Promise<{ candidate: LogoCandidate } | { error: string }> {
  if (!isSupportedLogoImage(asset)) return { error: LOGO_NOT_IMAGE };
  const known =
    typeof asset.width === "number" && asset.width > 0 && typeof asset.height === "number" && asset.height > 0
      ? { width: asset.width, height: asset.height }
      : await measureLogoImage(asset.uri);
  if (!known) return { error: LOGO_NOT_IMAGE };
  const check = validateLogoDimensions(known.width, known.height);
  if (!check.ok) return { error: check.message };
  return { candidate: { asset, width: check.width, height: check.height } };
}

function loadHtmlImage(uri: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new window.Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("logo_image_decode_failed"));
    img.src = uri;
  });
}

async function encodeOnWeb(
  candidate: LogoCandidate,
  crop: LogoCropRect,
  step: LogoExportStep,
): Promise<EncodedLogoStep> {
  const img = await loadHtmlImage(candidate.asset.uri);
  const naturalW = img.naturalWidth || img.width || candidate.width;
  const naturalH = img.naturalHeight || img.height || candidate.height;
  const safeSide = clamp(crop.width, 1, Math.min(naturalW, naturalH));
  const originX = clamp(crop.originX, 0, Math.max(0, naturalW - safeSide));
  const originY = clamp(crop.originY, 0, Math.max(0, naturalH - safeSide));

  const canvas = document.createElement("canvas");
  canvas.width = step.side;
  canvas.height = step.side;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas_unavailable");
  if (step.format === "jpeg") {
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, step.side, step.side);
  }
  ctx.drawImage(img, originX, originY, safeSide, safeSide, 0, 0, step.side, step.side);

  const mimeType = step.format === "png" ? "image/png" : "image/jpeg";
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, mimeType, step.format === "jpeg" ? step.quality : undefined),
  );
  if (!blob) throw new Error("canvas_export_failed");

  const name = logoOutputName(candidate.asset.name, step.format);
  const file = new File([blob], name, { type: mimeType });
  const uri = URL.createObjectURL(blob);
  return {
    uri,
    width: step.side,
    height: step.side,
    size: blob.size,
    mimeType,
    file,
    revoke: () => URL.revokeObjectURL(uri),
  };
}

async function encodeOnNative(
  candidate: LogoCandidate,
  crop: LogoCropRect,
  step: LogoExportStep,
): Promise<EncodedLogoStep> {
  const manipulator = getImageManipulatorNative();
  if (!manipulator) throw new Error("manipulator_unavailable");
  const { ImageManipulator, SaveFormat } = manipulator;
  const safeSide = clamp(crop.width, 1, Math.min(Math.floor(candidate.width), Math.floor(candidate.height)));
  const safeCrop = {
    originX: clamp(crop.originX, 0, Math.max(0, Math.floor(candidate.width) - safeSide)),
    originY: clamp(crop.originY, 0, Math.max(0, Math.floor(candidate.height) - safeSide)),
    width: safeSide,
    height: safeSide,
  };

  let context = ImageManipulator.manipulate(candidate.asset.uri).crop(safeCrop);
  if (safeSide !== step.side) {
    context = context.resize({ width: step.side, height: step.side });
  }
  const rendered = await context.renderAsync();
  const format = step.format === "png" ? SaveFormat.PNG : SaveFormat.JPEG;
  const saved = await rendered.saveAsync({
    format,
    compress: step.format === "png" ? 1 : step.quality,
  });
  const size = await measureFileSize({ uri: saved.uri });
  return {
    uri: saved.uri,
    width: saved.width || step.side,
    height: saved.height || step.side,
    size,
    mimeType: step.format === "png" ? "image/png" : "image/jpeg",
  };
}

/**
 * Crop, resize into `[512, 4096]` and compress under 5 MiB.
 *
 * Accepts an optional `encodeStep` override so unit tests can exercise every
 * resize and compression-ladder branch deterministically.
 */
export async function exportCroppedLogo(
  candidate: LogoCandidate,
  crop: LogoCropRect,
  options: { encodeStep?: LogoStepEncoder; untouched?: boolean } = {},
): Promise<ExportLogoOutcome> {
  const onWeb = Platform.OS === "web" && typeof document !== "undefined";
  const encoder: LogoStepEncoder | null =
    options.encodeStep ?? (onWeb ? encodeOnWeb : getImageManipulatorNative() ? encodeOnNative : null);

  if (!encoder) {
    if (options.untouched && isAlreadyValidSquareLogo(candidate.asset, candidate.width, candidate.height)) {
      return { asset: candidate.asset, width: candidate.width, height: candidate.height };
    }
    return { error: LOGO_CROP_NEEDS_REBUILD };
  }

  const steps = logoExportSteps(crop.width, candidate.asset);
  let sawOversized = false;

  for (const step of steps) {
    let encoded: EncodedLogoStep;
    try {
      encoded = await encoder(candidate, crop, step);
    } catch {
      continue;
    }

    const square =
      encoded.width === encoded.height &&
      encoded.width >= LOGO_MIN_SIDE &&
      encoded.width <= LOGO_MAX_SIDE;

    // On native when `getInfoAsync` is unavailable, PNG of an unknown size is
    // only trusted at 512 px; JPEG at <= 1024 px is well under 5 MiB.
    const sizeKnownOk = encoded.size != null && encoded.size > 0 && encoded.size <= LOGO_MAX_BYTES;
    const sizeUnknownSafe =
      encoded.size == null && (step.format === "jpeg" || step.side <= LOGO_MIN_SIDE);

    if (square && (sizeKnownOk || sizeUnknownSafe)) {
      return {
        asset: {
          uri: encoded.uri,
          name: logoOutputName(candidate.asset.name, step.format),
          mimeType: encoded.mimeType,
          size: encoded.size ?? undefined,
          file: encoded.file,
        },
        width: encoded.width,
        height: encoded.height,
        revoke: encoded.revoke,
      };
    }

    encoded.revoke?.();
    if (encoded.size != null && encoded.size > LOGO_MAX_BYTES) {
      sawOversized = true;
    }
  }

  return { error: sawOversized ? LOGO_TOO_LARGE_AFTER_COMPRESS : LOGO_NOT_IMAGE };
}
