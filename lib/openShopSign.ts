import * as WebBrowser from "expo-web-browser";
import { Alert } from "react-native";

import { shopCode } from "@/lib/shopCode";

// A verified app link intercepted the public sign. Use the browser sheet to
// avoid dispatching it straight back to this app. Never forward raw input.
export async function openPublicSign(page: string): Promise<void> {
  const code = shopCode(/^\/scan\?code=([A-Z]{2}-\d{4})$/.exec(page)?.[1]);
  try {
    await WebBrowser.openBrowserAsync("https://gridgo.talasora.com/s/" + (code ?? "invalid"));
  } catch {
    Alert.alert("Couldn’t open the shop", "Open gridgo.talasora.com/s in your browser and enter the code on the sign.");
  }
}
