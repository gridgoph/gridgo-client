/**
 * Make a big photo smaller on the phone before it is sent.
 *
 * Which files and how far is `photoPlan` (`lib/upload/policy.ts`); this only
 * does the work. Anything that goes wrong here sends the file as picked: a
 * photo that could not be shrunk is still a photo GRIDGO can take.
 */

import type { UploadAsset } from "@/lib/api";
import { getImageManipulatorNative } from "@/lib/nativeModules";
import { jpegName, photoPlan, resizeTarget } from "@/lib/upload/policy";

export type PreparedAsset = UploadAsset & { size?: number | null };

/** A retry of the same picked photo reuses the smaller copy already made. */
const prepared = new Map<string, PreparedAsset>();

export async function preparePhoto(asset: PreparedAsset, purpose: string): Promise<PreparedAsset> {
  const plan = photoPlan(purpose, asset);
  if (!plan || asset.file) return asset;
  const cacheKey = `${purpose}|${asset.uri}`;
  const cached = prepared.get(cacheKey);
  if (cached) return cached;
  const manipulator = getImageManipulatorNative();
  if (!manipulator) return asset;
  try {
    const { ImageManipulator, SaveFormat } = manipulator;
    const original = await ImageManipulator.manipulate(asset.uri).renderAsync();
    const target = resizeTarget(original.width, original.height, plan.longEdge);
    const image = target
      ? await ImageManipulator.manipulate(asset.uri).resize(target).renderAsync()
      : original;
    const saved = await image.saveAsync({ compress: plan.quality, format: SaveFormat.JPEG });
    const result: PreparedAsset = {
      uri: saved.uri,
      name: jpegName(asset.name),
      mimeType: "image/jpeg",
      // The picked size is the big photo's, not this one's: left unknown, so
      // the send weighs the smaller copy itself before checking its limit.
      size: null,
    };
    prepared.set(cacheKey, result);
    return result;
  } catch {
    return asset;
  }
}

/** Test hook: forget the smaller copies made so far. */
export function forgetPreparedPhotos(): void {
  prepared.clear();
}
