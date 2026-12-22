import { ActionSheetIOS, Platform } from "react-native";

import { PROOF_MIME_TYPES } from "@/lib/checkout";
import { PICK_READ_ERROR, type PickResult } from "@/lib/expressPicker";
import { getImagePickerNative } from "@/lib/nativeModules";

/**
 * Where a payment receipt is picked from on iPhone. The document picker there
 * is the Files sheet and cannot reach Photos, which is where a wallet's
 * screenshot is (rel731 I4), so the client says which. Every other platform,
 * and a build without the photo picker, keeps its one picker.
 */
export type ReceiptSource = "photos" | "files";
export type ReceiptSourceQuestion = { answer: Promise<ReceiptSource | null>; close: () => void };

export const asksReceiptSource = () => Platform.OS === "ios" && getImagePickerNative() != null;

/** The system's own sheet. `close` takes it away and answers null, as Cancel does. */
export function askReceiptSource(): ReceiptSourceQuestion {
  let settle: (source: ReceiptSource | null) => void = () => undefined;
  let open = true;
  const answer = new Promise<ReceiptSource | null>((resolve) => {
    settle = (source) => {
      open = false;
      resolve(source);
    };
  });
  ActionSheetIOS.showActionSheetWithOptions(
    { options: ["Photos", "Files", "Cancel"], cancelButtonIndex: 2 },
    (index) => settle(index === 0 ? "photos" : index === 1 ? "files" : null),
  );
  return {
    answer,
    close: () => {
      if (!open) return;
      ActionSheetIOS.dismissActionSheet();
      settle(null);
    },
  };
}

/**
 * One picture from the system photo picker, which runs outside the app and
 * needs no photo permission. "Compatible" asks iOS for a JPEG of a HEIC photo.
 * Anything still not a type GRIDGO takes is named HEIC, so the upload turns it
 * into a JPEG as it does those (`lib/upload/policy.ts`).
 */
export async function pickReceiptPhoto(): Promise<PickResult> {
  const picker = getImagePickerNative();
  if (!picker) throw new Error(PICK_READ_ERROR);
  let result;
  try {
    result = await picker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsEditing: false,
      allowsMultipleSelection: false,
      quality: 1,
      preferredAssetRepresentationMode: "compatible" as never,
    });
  } catch {
    throw new Error(PICK_READ_ERROR);
  }
  if (result.canceled) return { canceled: true };
  return {
    canceled: false,
    assets: result.assets.map((asset) => {
      const type = asset.mimeType?.toLowerCase() ?? "";
      return {
        uri: asset.uri,
        name: asset.fileName ?? "receipt.jpg",
        mimeType: PROOF_MIME_TYPES.includes(type) ? type : "image/heic",
        size: asset.fileSize,
      };
    }),
  };
}
