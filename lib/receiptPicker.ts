/**
 * Opening the picker for a payment receipt screenshot.
 *
 * On Android it is the system photo picker (expo-image-picker): lighter than
 * the Files app, and the one picker whose answer survives Android closing
 * GRIDGO behind it — `getPendingResultAsync` hands the restarted app what was
 * chosen (gridgo-client#548). expo-document-picker drops its answer with the
 * process. Elsewhere, and on a build without the image picker, it is the
 * document picker it always was.
 */

import { Platform } from "react-native";

import { getDocumentPickerNative, getImageLibraryNative } from "@/lib/nativeModules";

export type ReceiptAsset = {
  uri: string;
  name: string;
  mimeType: string | null;
  size: number | null;
  file?: Blob;
};

export type ReceiptPick =
  | { status: "picked"; asset: ReceiptAsset | null }
  | { status: "canceled" }
  /** No picker on this build. */
  | { status: "unavailable" };

type LibraryAsset = { uri?: string; fileName?: string | null; mimeType?: string | null; fileSize?: number | null };

function fromLibrary(asset: LibraryAsset | undefined): ReceiptAsset | null {
  if (!asset?.uri) return null;
  return {
    uri: asset.uri,
    name: asset.fileName || asset.uri.split("/").pop() || "receipt.jpg",
    mimeType: asset.mimeType ?? null,
    size: typeof asset.fileSize === "number" ? asset.fileSize : null,
  };
}

function photoLibrary() {
  return Platform.OS === "android" ? getImageLibraryNative() : null;
}

/** Throws when the picker would not open. */
export async function openReceiptPicker(types: string[]): Promise<ReceiptPick> {
  const library = photoLibrary();
  if (library) {
    // Quality left at 1: the screenshot is copied as it is, never decoded into a bitmap.
    const result = await library.launchImageLibraryAsync({ mediaTypes: ["images"], allowsMultipleSelection: false });
    if (result.canceled) return { status: "canceled" };
    return { status: "picked", asset: fromLibrary(result.assets?.[0]) };
  }
  const documents = getDocumentPickerNative();
  if (!documents) return { status: "unavailable" };
  const result = await documents.getDocumentAsync({ type: types, multiple: false, copyToCacheDirectory: true });
  if (result.canceled) return { status: "canceled" };
  const asset = result.assets?.[0];
  if (!asset?.uri) return { status: "picked", asset: null };
  return {
    status: "picked",
    asset: {
      uri: asset.uri,
      name: asset.name,
      mimeType: asset.mimeType ?? null,
      size: typeof asset.size === "number" ? asset.size : null,
      file: "file" in asset ? (asset as { file?: Blob }).file : undefined,
    },
  };
}

/**
 * What the photo picker chose for the app Android closed, or null: nothing
 * chosen, a cancel, an error, or a platform and picker that keep no answer.
 */
export async function pendingReceipt(): Promise<ReceiptAsset | null> {
  const library = photoLibrary();
  if (!library) return null;
  try {
    const result = await library.getPendingResultAsync();
    if (!result || !("canceled" in result) || result.canceled) return null;
    return fromLibrary(result.assets?.[0]);
  } catch {
    return null;
  }
}
