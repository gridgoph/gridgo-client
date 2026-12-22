/**
 * Native modules that a USB development APK may not have been rebuilt with.
 *
 * Requiring the JS package still throws `Cannot find native module '…'` at
 * import time when the binary is older than the JS, and LogBox reports that
 * throw as uncaught even from a try/catch. Probe first; load the package only
 * when the native module is actually on the phone.
 *
 * Jest has no native binary, so the probe is skipped there and the usual
 * `jest.mock` of the JS package is used.
 */

import { Platform, UIManager } from "react-native";

import { canPickOnWeb, pickFileOnWeb } from "@/lib/webFilePick";

type DocumentPickerNative = typeof import("expo-document-picker");
type DateTimePickerNative = typeof import("@react-native-community/datetimepicker");
type FileSystemLegacyNative = typeof import("expo-file-system/legacy");
type MediaLibraryNative = typeof import("expo-media-library/legacy");
type LocationNative = typeof import("expo-location");
type SharingNative = typeof import("expo-sharing");
type ImageManipulatorNative = typeof import("expo-image-manipulator");
type ImagePickerNative = typeof import("expo-image-picker");

let documentPickerNative: DocumentPickerNative | null | undefined;
let dateTimePickerNative: DateTimePickerNative | null | undefined;
let fileSystemLegacyNative: FileSystemLegacyNative | null | undefined;
let mediaLibraryNative: MediaLibraryNative | null | undefined;
let locationNative: LocationNative | null | undefined;
let sharingNative: SharingNative | null | undefined;
let imageManipulatorNative: ImageManipulatorNative | null | undefined;
let imagePickerNative: ImagePickerNative | null | undefined;

export const FILE_PICKER_NEEDS_REBUILD =
  "Choosing a file needs a rebuilt GRIDGO app on this phone. Everything else on this screen still works.";

export const DEADLINE_PICKER_NEEDS_REBUILD =
  "Setting a deadline needs a rebuilt GRIDGO app on this phone. Everything else on this screen still works.";

export const LOCATION_NEEDS_REBUILD =
  "Pinning your location needs a rebuilt GRIDGO app on this phone. Search for the place, or tap the map.";

function optionalNative(name: string): unknown {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { requireOptionalNativeModule } = require("expo-modules-core") as {
      requireOptionalNativeModule: (moduleName: string) => unknown;
    };
    return requireOptionalNativeModule(name);
  } catch {
    return null;
  }
}

function nativeModulePresent(name: string): boolean {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { NativeModules, TurboModuleRegistry } = require("react-native") as {
      NativeModules?: Record<string, unknown>;
      TurboModuleRegistry?: { get?: (moduleName: string) => unknown };
    };
    if (TurboModuleRegistry?.get?.(name)) return true;
    if (NativeModules?.[name]) return true;
  } catch {
    // Fall through to the Expo probe.
  }
  return Boolean(optionalNative(name));
}

function inJest(): boolean {
  return typeof process !== "undefined" && Boolean(process.env.JEST_WORKER_ID);
}

function webDocumentPicker(): DocumentPickerNative {
  return {
    getDocumentAsync: async (options?: { type?: string | string[] }) => {
      const accept = Array.isArray(options?.type)
        ? options.type.join(",")
        : options?.type || "*/*";
      const picked = await pickFileOnWeb(accept);
      if (!picked) return { canceled: true, assets: [] };
      return {
        canceled: false,
        assets: [
          {
            uri: picked.uri,
            name: picked.name,
            mimeType: picked.mimeType ?? undefined,
            size: picked.size ?? undefined,
            file: picked.file,
          },
        ],
      };
    },
  } as DocumentPickerNative;
}

export function getDocumentPickerNative(): DocumentPickerNative | null {
  if (documentPickerNative !== undefined) return documentPickerNative;
  if (canPickOnWeb()) {
    documentPickerNative = webDocumentPicker();
    return documentPickerNative;
  }
  if (!inJest() && !optionalNative("ExpoDocumentPicker")) {
    documentPickerNative = null;
    return null;
  }
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    documentPickerNative = require("expo-document-picker") as DocumentPickerNative;
    return documentPickerNative;
  } catch {
    documentPickerNative = null;
    return null;
  }
}

export function getDateTimePickerNative(): DateTimePickerNative | null {
  if (dateTimePickerNative !== undefined) return dateTimePickerNative;
  // Android registers a TurboModule. The iOS picker is a native view.
  if (!inJest() && !(Platform.OS === "ios"
    ? UIManager.hasViewManagerConfig("RNDateTimePicker")
    : Platform.OS === "android" && nativeModulePresent("RNCDatePicker"))) {
    dateTimePickerNative = null;
    return null;
  }
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const loaded = require("@react-native-community/datetimepicker") as DateTimePickerNative & {
      default?: DateTimePickerNative["default"];
    };
    dateTimePickerNative = {
      ...loaded,
      default: loaded.default ?? (loaded as unknown as DateTimePickerNative["default"]),
      DateTimePickerAndroid: loaded.DateTimePickerAndroid,
    };
    return dateTimePickerNative;
  } catch {
    dateTimePickerNative = null;
    return null;
  }
}

export function getFileSystemLegacyNative(): FileSystemLegacyNative | null {
  if (fileSystemLegacyNative !== undefined) return fileSystemLegacyNative;
  if (!inJest() && !optionalNative("ExponentFileSystem")) {
    fileSystemLegacyNative = null;
    return null;
  }
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    fileSystemLegacyNative = require("expo-file-system/legacy") as FileSystemLegacyNative;
    return fileSystemLegacyNative;
  } catch {
    fileSystemLegacyNative = null;
    return null;
  }
}

export function getMediaLibraryNative(): MediaLibraryNative | null {
  if (mediaLibraryNative !== undefined) return mediaLibraryNative;
  if (!inJest() && !optionalNative("ExpoMediaLibrary")) {
    mediaLibraryNative = null;
    return null;
  }
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    mediaLibraryNative = require("expo-media-library/legacy") as MediaLibraryNative;
    return mediaLibraryNative;
  } catch {
    mediaLibraryNative = null;
    return null;
  }
}

export function getLocationNative(): LocationNative | null {
  if (locationNative !== undefined) return locationNative;
  if (!inJest() && !optionalNative("ExpoLocation")) {
    locationNative = null;
    return null;
  }
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    locationNative = require("expo-location") as LocationNative;
    return locationNative;
  } catch {
    locationNative = null;
    return null;
  }
}

/** expo-sharing: the share sheet for a file. Absent from an APK built before it was added. */
export function getSharingNative(): SharingNative | null {
  if (sharingNative !== undefined) return sharingNative;
  if (!inJest() && !optionalNative("ExpoSharing")) {
    sharingNative = null;
    return null;
  }
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    sharingNative = require("expo-sharing") as SharingNative;
    return sharingNative;
  } catch {
    sharingNative = null;
    return null;
  }
}

/**
 * expo-image-manipulator: makes a big photo smaller before it is sent
 * (`lib/upload/compress.ts`). Without it a photo is simply sent as picked.
 * The web build sends as picked too: a browser upload is not the slow path.
 */
export function getImageManipulatorNative(): ImageManipulatorNative | null {
  if (imageManipulatorNative !== undefined) return imageManipulatorNative;
  if (canPickOnWeb() || (!inJest() && !optionalNative("ExpoImageManipulator"))) {
    imageManipulatorNative = null;
    return null;
  }
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    imageManipulatorNative = require("expo-image-manipulator") as ImageManipulatorNative;
    return imageManipulatorNative;
  } catch {
    imageManipulatorNative = null;
    return null;
  }
}

/**
 * expo-image-picker: opens the system photo library on Android and iOS without
 * requiring broad media permissions. On web (or a binary built before it was
 * added), callers fall back to `pickImage()` (`expo-document-picker` / browser
 * file input).
 */
export function getImagePickerNative(): ImagePickerNative | null {
  if (imagePickerNative !== undefined) return imagePickerNative;
  if (canPickOnWeb() || !optionalNative("ExponentImagePicker")) {
    imagePickerNative = null;
    return null;
  }
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    imagePickerNative = require("expo-image-picker") as ImagePickerNative;
    return imagePickerNative;
  } catch {
    imagePickerNative = null;
    return null;
  }
}

type CameraNative = typeof import("expo-camera");
let cameraNative: CameraNative | null | undefined;

/**
 * expo-camera: the in-app QR scanner on Join an org. A build from before it
 * was added has no `ExpoCamera`, and the screen then offers only the picture
 * and the link, never a camera button that cannot open. The web build loads
 * the package's browser camera.
 */
export function getCameraNative(): CameraNative | null {
  if (cameraNative !== undefined) return cameraNative;
  if (!canPickOnWeb() && !inJest() && !optionalNative("ExpoCamera")) {
    cameraNative = null;
    return null;
  }
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    cameraNative = require("expo-camera") as CameraNative;
    return cameraNative;
  } catch {
    cameraNative = null;
    return null;
  }
}

type ScreenCaptureNative = typeof import("expo-screen-capture");
let screenCaptureNative: ScreenCaptureNative | null | undefined;

/**
 * expo-screen-capture: blanks the recent-apps thumbnail and blocks screen
 * capture while Member card is focused. A binary built before it was added
 * (or web) has no `ExpoScreenCapture`, so the screen still renders cleanly.
 */
export function getScreenCaptureNative(): ScreenCaptureNative | null {
  if (screenCaptureNative !== undefined) return screenCaptureNative;
  if (canPickOnWeb() || (!inJest() && !optionalNative("ExpoScreenCapture"))) {
    screenCaptureNative = null;
    return null;
  }
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    screenCaptureNative = require("expo-screen-capture") as ScreenCaptureNative;
    return screenCaptureNative;
  } catch {
    screenCaptureNative = null;
    return null;
  }
}
