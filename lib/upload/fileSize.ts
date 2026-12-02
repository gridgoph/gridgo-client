/**
 * How many bytes a picked file holds, without reading it.
 *
 * The picker usually says. When it does not, a browser `File` knows its own
 * size, and on a phone the file system can be asked (`getInfoAsync` is a
 * stat, not a read, so a 200 MB artwork costs nothing here). Anything that
 * goes wrong answers null: GRIDGO still checks the size when the file lands.
 */

import { Platform } from "react-native";

import { getFileSystemLegacyNative } from "@/lib/nativeModules";

export type MeasurableFile = { uri: string; size?: number | null; file?: Blob };

function known(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : null;
}

export async function measureFileSize(asset: MeasurableFile): Promise<number | null> {
  const given = known(asset.size);
  if (given != null) return given;
  const blob = known(asset.file?.size);
  if (blob != null) return blob;
  if (Platform.OS === "web" || !asset.uri) return null;
  const fileSystem = getFileSystemLegacyNative();
  if (!fileSystem?.getInfoAsync) return null;
  try {
    const info = await fileSystem.getInfoAsync(asset.uri);
    return info?.exists ? known((info as { size?: unknown }).size) : null;
  } catch {
    // Expo Go cannot stat every picker copy; the upload still goes.
    return null;
  }
}
