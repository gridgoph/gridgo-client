import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Image } from "react-native";

import * as nativeModules from "@/lib/nativeModules";
import {
  clampLogoTransform,
  exportCroppedLogo,
  isSupportedLogoImage,
  LOGO_CROP_NEEDS_REBUILD,
  LOGO_EXPORT_MAX_SIDE,
  LOGO_MAX_BYTES,
  LOGO_MAX_SIDE,
  LOGO_MIN_SIDE,
  LOGO_NOT_IMAGE,
  LOGO_TOO_LARGE_AFTER_COMPRESS,
  LOGO_TOO_SMALL,
  logoCropRect,
  logoExportSteps,
  maxLogoZoom,
  pickLogoSource,
  preparePickedLogo,
  targetLogoSide,
  validateLogoDimensions,
  zoomLogoTransform,
  type LogoCandidate,
} from "@/lib/partnerLogo";
import * as pickImageModule from "@/lib/pickImage";
import * as fileSize from "@/lib/upload/fileSize";

afterEach(() => jest.restoreAllMocks());

describe("partner logo validation", () => {
  it.each([
    { mimeType: "image/jpeg", name: "photo.jpg" },
    { mimeType: "image/png", name: "crest.png" },
    { mimeType: "image/webp", name: "logo.webp" },
    { mimeType: "image/heic", name: "IMG_1024.HEIC" },
    { mimeType: null, name: "crest.png" },
  ])("accepts raster image %p", (file) => {
    expect(isSupportedLogoImage(file)).toBe(true);
  });

  it.each([
    { mimeType: "application/pdf", name: "logo.pdf" },
    { mimeType: "text/plain", name: "notes.txt" },
    { mimeType: "image/svg+xml", name: "vector.svg" },
    { mimeType: "image/gif", name: "animated.gif" },
    { mimeType: "video/mp4", name: "clip.mp4" },
    { mimeType: null, name: "document.pdf" },
  ])("refuses non-image or unsupported %p", (file) => {
    expect(isSupportedLogoImage(file)).toBe(false);
  });

  it.each([
    [256, 256],
    [511, 512],
    [1200, 400],
    [400, 1200],
  ])("refuses %i×%i with the plain too-small message", (w, h) => {
    expect(validateLogoDimensions(w, h)).toEqual({
      ok: false,
      reason: "too_small",
      message: LOGO_TOO_SMALL,
    });
  });

  it("refuses zero or non-finite dimensions as not an image", () => {
    expect(validateLogoDimensions(0, 1000)).toEqual({
      ok: false,
      reason: "not_image",
      message: LOGO_NOT_IMAGE,
    });
    expect(validateLogoDimensions(Number.NaN, 1000)).toEqual({
      ok: false,
      reason: "not_image",
      message: LOGO_NOT_IMAGE,
    });
  });

  it.each([
    [512, 512],
    [1000, 512],
    [4000, 3000],
    [6000, 4000],
    [5000, 5000],
  ])("accepts %i×%i for cropping", (w, h) => {
    expect(validateLogoDimensions(w, h)).toEqual({ ok: true, width: w, height: h });
  });

  it("prepares a huge non-square phone photo even when the original exceeds 5 MB", async () => {
    jest.spyOn(Image, "getSize").mockImplementation((_uri, ok) => ok(6000, 4000));
    const result = await preparePickedLogo({
      uri: "file:///camera.jpg",
      name: "IMG_9001.jpg",
      mimeType: "image/jpeg",
      size: 12 * 1024 * 1024,
    });
    expect(result).toEqual({
      candidate: {
        asset: expect.objectContaining({ uri: "file:///camera.jpg" }),
        width: 6000,
        height: 4000,
      },
    });
  });

  it("refuses an unreadable file or non-image before opening the cropper", async () => {
    expect(
      await preparePickedLogo({
        uri: "file:///doc.pdf",
        name: "doc.pdf",
        mimeType: "application/pdf",
      }),
    ).toEqual({ error: LOGO_NOT_IMAGE });

    jest.spyOn(Image, "getSize").mockImplementation((_uri, _ok, fail) => fail?.(new Error("bad")));
    expect(
      await preparePickedLogo({
        uri: "file:///corrupt.jpg",
        name: "corrupt.jpg",
        mimeType: "image/jpeg",
      }),
    ).toEqual({ error: LOGO_NOT_IMAGE });
  });
});

describe("square crop geometry", () => {
  it("centers a landscape photo at 1× zoom and keeps an exact square", () => {
    const rect = logoCropRect(4000, 3000, 300, { zoom: 1, offsetX: 0, offsetY: 0 });
    expect(rect).toEqual({ originX: 500, originY: 0, width: 3000, height: 3000 });
  });

  it("centers a portrait photo at 1× zoom and keeps an exact square", () => {
    const rect = logoCropRect(3000, 4000, 300, { zoom: 1, offsetX: 0, offsetY: 0 });
    expect(rect).toEqual({ originX: 0, originY: 500, width: 3000, height: 3000 });
  });

  it("clamps panning strictly to the image edges without leaving blank margins", () => {
    // Shifting right (+9999) shows the left edge (originX = 0).
    const leftEdge = logoCropRect(4000, 3000, 300, { zoom: 1, offsetX: 9999, offsetY: 9999 });
    expect(leftEdge).toEqual({ originX: 0, originY: 0, width: 3000, height: 3000 });

    // Shifting left (-9999) shows the right edge (originX = 1000, 1000 + 3000 = 4000).
    const rightEdge = logoCropRect(4000, 3000, 300, { zoom: 1, offsetX: -9999, offsetY: -9999 });
    expect(rightEdge).toEqual({ originX: 1000, originY: 0, width: 3000, height: 3000 });
  });

  it("zooms around the crop center and never drops the cropped square below 512 px", () => {
    const zoomed = zoomLogoTransform(4000, 3000, 300, { zoom: 1, offsetX: 0, offsetY: 0 }, 2);
    expect(zoomed.zoom).toBe(2);
    expect(logoCropRect(4000, 3000, 300, zoomed)).toEqual({
      originX: 1250,
      originY: 750,
      width: 1500,
      height: 1500,
    });

    // Requesting extreme zoom caps at shortSide / 512 so source crop stays >= 512 px.
    expect(maxLogoZoom(1024, 1500)).toBe(2);
    const maxClamped = clampLogoTransform(1024, 1500, 300, { zoom: 10, offsetX: 0, offsetY: 0 });
    expect(maxClamped.zoom).toBe(2);
    const maxRect = logoCropRect(1024, 1500, 300, maxClamped);
    expect(maxRect.width).toBe(LOGO_MIN_SIDE);
    expect(maxRect.height).toBe(LOGO_MIN_SIDE);
  });
});

describe("resize into range and compression under 5 MB", () => {
  it("clamps cropped sides into 512..4096 (capped at 1024)", () => {
    expect(targetLogoSide(512)).toBe(512);
    expect(targetLogoSide(800)).toBe(800);
    expect(targetLogoSide(3000)).toBe(LOGO_EXPORT_MAX_SIDE);
    expect(targetLogoSide(6000)).toBe(LOGO_EXPORT_MAX_SIDE);
    expect(targetLogoSide(400)).toBe(LOGO_MIN_SIDE);
  });

  it("plans PNG first for transparent-capable sources, then JPEG steps", () => {
    const pngSteps = logoExportSteps(2400, { mimeType: "image/png", name: "crest.png" });
    expect(pngSteps[0]).toEqual({ side: LOGO_EXPORT_MAX_SIDE, format: "png", quality: 1 });
    expect(pngSteps.some((s) => s.format === "jpeg")).toBe(true);
    for (const step of pngSteps) {
      expect(step.side).toBeGreaterThanOrEqual(LOGO_MIN_SIDE);
      expect(step.side).toBeLessThanOrEqual(LOGO_MAX_SIDE);
    }

    const jpegSteps = logoExportSteps(2400, { mimeType: "image/jpeg", name: "photo.jpg" });
    expect(jpegSteps.every((s) => s.format === "jpeg")).toBe(true);
  });

  it("resizes a 5000×5000 crop into 512..4096 and compresses under 5 MB", async () => {
    const candidate: LogoCandidate = {
      asset: { uri: "file:///big.jpg", name: "big.jpg", mimeType: "image/jpeg", size: 9_000_000 },
      width: 5000,
      height: 5000,
    };
    const seen: { side: number; quality: number }[] = [];
    const result = await exportCroppedLogo(
      candidate,
      { originX: 0, originY: 0, width: 5000, height: 5000 },
      {
        encodeStep: async (_cand, _crop, step) => {
          seen.push({ side: step.side, quality: step.quality });
          // First two tries simulate files still over 5 MB; third fits cleanly under 5 MB.
          const oversized = seen.length < 3;
          return {
            uri: `file:///out-${seen.length}.jpg`,
            width: step.side,
            height: step.side,
            size: oversized ? LOGO_MAX_BYTES + 1024 : 420_000,
            mimeType: "image/jpeg",
          };
        },
      },
    );

    expect(seen).toHaveLength(3);
    expect(result).toEqual({
      asset: expect.objectContaining({
        uri: "file:///out-3.jpg",
        name: "big.jpg",
        mimeType: "image/jpeg",
        size: 420_000,
      }),
      width: LOGO_EXPORT_MAX_SIDE,
      height: LOGO_EXPORT_MAX_SIDE,
      revoke: undefined,
    });
  });

  it("falls back from oversized PNG to compressed JPEG under 5 MB and revokes discarded URLs", async () => {
    const candidate: LogoCandidate = {
      asset: { uri: "blob:crest", name: "crest.png", mimeType: "image/png", size: 8_000_000 },
      width: 2048,
      height: 2048,
    };
    const revoked: string[] = [];
    const result = await exportCroppedLogo(
      candidate,
      { originX: 0, originY: 0, width: 2048, height: 2048 },
      {
        encodeStep: async (_cand, _crop, step) => {
          const uri = `blob:${step.format}-${step.side}-${step.quality}`;
          return {
            uri,
            width: step.side,
            height: step.side,
            size: step.format === "png" ? LOGO_MAX_BYTES + 500 : 380_000,
            mimeType: step.format === "png" ? "image/png" : "image/jpeg",
            revoke: () => revoked.push(uri),
          };
        },
      },
    );

    expect(revoked).toEqual(["blob:png-1024-1", "blob:png-512-1"]);
    expect("asset" in result && result.asset).toMatchObject({
      name: "crest.jpg",
      mimeType: "image/jpeg",
      size: 380_000,
    });
  });

  it("returns a plain message if every compression step remains over 5 MB", async () => {
    const candidate: LogoCandidate = {
      asset: { uri: "file:///noisy.jpg", name: "noisy.jpg", mimeType: "image/jpeg" },
      width: 1024,
      height: 1024,
    };
    const result = await exportCroppedLogo(
      candidate,
      { originX: 0, originY: 0, width: 1024, height: 1024 },
      {
        encodeStep: async (_cand, _crop, step) => ({
          uri: "file:///still-big.jpg",
          width: step.side,
          height: step.side,
          size: LOGO_MAX_BYTES + 1,
          mimeType: "image/jpeg",
        }),
      },
    );
    expect(result).toEqual({ error: LOGO_TOO_LARGE_AFTER_COMPRESS });
  });

  it("crops and resizes through expo-image-manipulator on native", async () => {
    const saveAsync = jest.fn(async () => ({
      uri: "file:///cache/cropped.jpg",
      width: LOGO_EXPORT_MAX_SIDE,
      height: LOGO_EXPORT_MAX_SIDE,
    }));
    const renderAsync = jest.fn(async () => ({
      width: LOGO_EXPORT_MAX_SIDE,
      height: LOGO_EXPORT_MAX_SIDE,
      saveAsync,
    }));
    const resize = jest.fn(() => ({ renderAsync }));
    const crop = jest.fn(() => ({ resize, renderAsync }));
    const manipulate = jest.fn(() => ({ crop }));

    jest.spyOn(nativeModules, "getImageManipulatorNative").mockReturnValue({
      ImageManipulator: { manipulate },
      SaveFormat: { JPEG: "jpeg", PNG: "png", WEBP: "webp" },
    } as unknown as ReturnType<typeof nativeModules.getImageManipulatorNative>);
    jest.spyOn(fileSize, "measureFileSize").mockResolvedValue(310_000);

    const candidate: LogoCandidate = {
      asset: { uri: "file:///camera.jpg", name: "IMG_01.jpg", mimeType: "image/jpeg" },
      width: 4000,
      height: 3000,
    };
    const result = await exportCroppedLogo(candidate, {
      originX: 500,
      originY: 0,
      width: 3000,
      height: 3000,
    });

    expect(manipulate).toHaveBeenCalledWith("file:///camera.jpg");
    expect(crop).toHaveBeenCalledWith({ originX: 500, originY: 0, width: 3000, height: 3000 });
    expect(resize).toHaveBeenCalledWith({ width: LOGO_EXPORT_MAX_SIDE, height: LOGO_EXPORT_MAX_SIDE });
    expect(saveAsync).toHaveBeenCalledWith({ format: "jpeg", compress: 0.88 });
    expect(result).toEqual({
      asset: {
        uri: "file:///cache/cropped.jpg",
        name: "IMG_01.jpg",
        mimeType: "image/jpeg",
        size: 310_000,
        file: undefined,
      },
      width: LOGO_EXPORT_MAX_SIDE,
      height: LOGO_EXPORT_MAX_SIDE,
      revoke: undefined,
    });
  });

  it("handles an older binary without ExpoImageManipulator cleanly", async () => {
    jest.spyOn(nativeModules, "getImageManipulatorNative").mockReturnValue(null);

    const square: LogoCandidate = {
      asset: { uri: "file:///sq.png", name: "sq.png", mimeType: "image/png", size: 200_000 },
      width: 1024,
      height: 1024,
    };
    expect(
      await exportCroppedLogo(square, { originX: 0, originY: 0, width: 1024, height: 1024 }, { untouched: true }),
    ).toEqual({ asset: square.asset, width: 1024, height: 1024 });

    const wide: LogoCandidate = {
      asset: { uri: "file:///wide.jpg", name: "wide.jpg", mimeType: "image/jpeg", size: 200_000 },
      width: 1600,
      height: 1000,
    };
    expect(
      await exportCroppedLogo(wide, { originX: 300, originY: 0, width: 1000, height: 1000 }, { untouched: true }),
    ).toEqual({ error: LOGO_CROP_NEEDS_REBUILD });
  });

  it("prefers expo-image-picker on native and falls back to pickImage when unavailable", async () => {
    const launchImageLibraryAsync = jest.fn(async () => ({
      canceled: false,
      assets: [
        {
          uri: "file:///photos/IMG_4032.jpg",
          fileName: "IMG_4032.jpg",
          mimeType: "image/jpeg",
          fileSize: 6_200_000,
          width: 4032,
          height: 3024,
        },
      ],
    }));
    jest.spyOn(nativeModules, "getImagePickerNative").mockReturnValue({
      launchImageLibraryAsync,
    } as unknown as ReturnType<typeof nativeModules.getImagePickerNative>);

    const fromLibrary = await pickLogoSource();
    expect(launchImageLibraryAsync).toHaveBeenCalledWith(
      expect.objectContaining({ mediaTypes: ["images"], allowsEditing: false, quality: 1 }),
    );
    expect(fromLibrary).toEqual({
      asset: expect.objectContaining({
        uri: "file:///photos/IMG_4032.jpg",
        width: 4032,
        height: 3024,
        size: 6_200_000,
      }),
    });

    // If native picker is unavailable, falls back seamlessly to pickImage.
    launchImageLibraryAsync.mockRejectedValueOnce(Object.assign(new Error("unavailable"), { code: "ERR_UNAVAILABLE" }));
    const fallback = jest.spyOn(pickImageModule, "pickImage").mockResolvedValue({
      asset: { uri: "file:///files/logo.png", name: "logo.png", mimeType: "image/png", size: 200_000 },
    });
    const fromFallback = await pickLogoSource();
    expect(fallback).toHaveBeenCalled();
    expect(fromFallback).toEqual({
      asset: expect.objectContaining({ uri: "file:///files/logo.png" }),
    });
  });

  it("never statically imports native picker or manipulator modules", () => {
    for (const rel of ["../partnerLogo.ts", "../../components/organization/PartnerLogo.tsx"]) {
      const source = readFileSync(join(__dirname, rel), "utf8");
      expect(source).not.toMatch(/import\s+[^;]*from\s+["']expo-image-picker["']/);
      expect(source).not.toMatch(/import\s+[^;]*from\s+["']expo-image-manipulator["']/);
    }
  });
});
