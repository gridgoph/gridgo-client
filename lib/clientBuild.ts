import Constants from "expo-constants";
import { Platform } from "react-native";

export function clientBuild(os: string, version?: string | null, number?: string | null) {
  if (os !== "ios" && os !== "android") return null;
  if (!number || !/^\d+$/.test(number) || !Number.isSafeInteger(+number) || +number < 1) return null;
  const header = version && /^\d+\.\d+\.\d+$/.test(version)
    ? `${os === "ios" ? "client-ios" : "client"}/${version}+${+number}`
    : null;
  return { os, number: +number, header } as const;
}

// An OTA's manifest may name a newer build than the binary actually installed.
function installedClient() {
  if (Platform.OS === "web" || Constants.appOwnership === "expo" || Constants.executionEnvironment === "storeClient") return null;
  try {
    // Older development clients may not contain the native module.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const app = require("expo-application") as typeof import("expo-application");
    return clientBuild(Platform.OS, app.nativeApplicationVersion, app.nativeBuildVersion);
  } catch {
    return null;
  }
}

export const installedClientBuild = installedClient();
export const clientHeaders: Record<string, string> = installedClientBuild?.header
  ? { "X-GRIDGO-App": installedClientBuild.header }
  : {};
