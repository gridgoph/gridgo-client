/**
 * Keeping a file GRIDGO only hands to a signed-in person: a statement, an
 * approval record.
 *
 * The bytes are fetched with the session's bearer, so they cannot be opened as
 * a plain link. No new library: the web downloads a blob, iOS opens its share
 * panel (React Native's `Share` takes a file URL there), and Android asks for a
 * folder through the Storage Access Framework that `expo-file-system` already
 * carries.
 */

import { Platform, Share } from "react-native";

import { getFileSystemLegacyNative } from "@/lib/nativeModules";

export type SaveOutcome =
  | { kind: "cancelled" }
  | { kind: "saved"; message: string | null }
  /** GRIDGO answered with something other than the file. */
  | { kind: "refused"; status: number; body: string }
  /** This binary has no file system module; a rebuild is needed. */
  | { kind: "unavailable" };

type IsCurrent = () => boolean;
let downloadNumber = 0;

async function saveOnWeb(url: string, headers: Record<string, string>, name: string, isCurrent: IsCurrent): Promise<SaveOutcome> {
  const response = await fetch(url, { headers });
  if (!response.ok) return { kind: "refused", status: response.status, body: await response.text() };
  const blob = await response.blob();
  if (!isCurrent()) return { kind: "cancelled" };
  const href = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = href;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(href), 10_000);
  return { kind: "saved", message: `Downloaded ${name}.` };
}

/** Share only within the session and selection that requested this file. */
export async function saveSignedInFile(
  { url, headers }: { url: string; headers: Record<string, string> },
  filename: string,
  mime: string,
  isCurrent: IsCurrent,
): Promise<SaveOutcome> {
  if (!isCurrent()) return { kind: "cancelled" };
  const name = filename.replace(/[^a-zA-Z0-9_.-]/g, "_").replace(/^\.+/, "") || "document";
  if (Platform.OS === "web") return saveOnWeb(url, headers, name, isCurrent);

  const FileSystem = getFileSystemLegacyNative();
  if (!FileSystem?.cacheDirectory) return { kind: "unavailable" };
  // Two organizations can download statements with identical filenames. Give each
  // save its own directory while preserving the public filename on the share sheet.
  const directory = `${FileSystem.cacheDirectory}export-${Date.now()}-${++downloadNumber}/`;
  await FileSystem.makeDirectoryAsync(directory);
  try {
    if (!isCurrent()) return { kind: "cancelled" };
    const downloaded = await FileSystem.downloadAsync(url, directory + name, { headers });
    if (!isCurrent()) return { kind: "cancelled" };
    if (downloaded.status !== 200) {
      const body = await FileSystem.readAsStringAsync(downloaded.uri).catch(() => "");
      return { kind: "refused", status: downloaded.status, body };
    }

    if (Platform.OS === "android") {
      const saf = FileSystem.StorageAccessFramework;
      const permission = await saf.requestDirectoryPermissionsAsync();
      if (!permission.granted || !isCurrent()) return { kind: "cancelled" };
      const options = { encoding: FileSystem.EncodingType.Base64 };
      const bytes = await FileSystem.readAsStringAsync(downloaded.uri, options);
      if (!isCurrent()) return { kind: "cancelled" };
      const target = await saf.createFileAsync(permission.directoryUri, name.replace(/\.[a-z0-9]+$/i, ""), mime);
      if (!isCurrent()) return { kind: "cancelled" };
      await FileSystem.writeAsStringAsync(target, bytes, options);
      return { kind: "saved", message: `Saved ${name}.` };
    }

    const result = await Share.share({ url: downloaded.uri, title: name });
    return result.action === Share.dismissedAction ? { kind: "cancelled" } : { kind: "saved", message: null };
  } finally {
    await FileSystem.deleteAsync(directory, { idempotent: true }).catch(() => undefined);
  }
}

/** The `error` code in a refused body, or null. */
export function refusalCode(body: string): string | null {
  try {
    const parsed = JSON.parse(body) as { error?: unknown };
    return typeof parsed.error === "string" ? parsed.error : null;
  } catch {
    return null;
  }
}
