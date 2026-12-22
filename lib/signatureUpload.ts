/**
 * Sending a drawn signature to GRIDGO as its `approval_signature` PNG.
 *
 * The PNG is made in memory (`lib/signature.ts`) and is small — a few hundred
 * kilobytes at most — so unlike artwork it can be held whole. The web hands
 * `FormData` a named File; a phone writes the bytes to the cache first, because
 * React Native's `FormData` streams a file part from a URI.
 */

import { Platform } from "react-native";

import type { UploadAsset } from "@/lib/api";
import { startUpload } from "@/lib/upload/send";
import { getFileSystemLegacyNative } from "@/lib/nativeModules";
import { bytesToBase64, signaturePng, type Signature } from "@/lib/signature";

export const SIGNATURE_PURPOSE = "approval_signature";

let nextFile = 0;

async function send(asset: UploadAsset, signal?: AbortSignal) {
  if (signal?.aborted) throw new Error("signature_missing");
  const transfer = startUpload(asset, SIGNATURE_PURPOSE);
  const cancel = () => transfer.cancel();
  signal?.addEventListener("abort", cancel);
  try {
    return (await transfer.done).fileId;
  } finally {
    signal?.removeEventListener("abort", cancel);
  }
}

/** Uploads the signature and resolves with GRIDGO's file id once it is stored. */
export async function uploadSignature(signature: Signature, signal?: AbortSignal): Promise<string> {
  const png = signaturePng(signature);
  const name = `signature-${Date.now()}${nextFile++}.png`;
  const mimeType = "image/png";
  if (Platform.OS === "web") {
    const file = new File([Uint8Array.from(png).buffer], name, { type: mimeType });
    return send({ uri: name, name, mimeType, file }, signal);
  }
  const base64 = bytesToBase64(png);
  const fs = getFileSystemLegacyNative();
  if (!fs?.cacheDirectory) {
    return send({ uri: `data:image/png;base64,${base64}`, name, mimeType }, signal);
  }
  const uri = `${fs.cacheDirectory}${name}`;
  try {
    await fs.writeAsStringAsync(uri, base64, { encoding: fs.EncodingType.Base64 });
    return await send({ uri, name, mimeType }, signal);
  } finally {
    // Only the transient PNG created here. It can be regenerated from the draft for a retry.
    await fs.deleteAsync(uri, { idempotent: true }).catch(() => undefined);
  }
}
