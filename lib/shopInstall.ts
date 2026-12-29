import AsyncStorage from "@react-native-async-storage/async-storage";
import { defaultHandoverReaders } from "@/lib/inviteHandover";
import { shopReferrer } from "@/lib/shopCode";

const key = "gridgo:shop-referrer-checked";
let claimed = false;

/** The first signed-in account consumes the install, even if it isn't a tester.
 * Only a marker is stored. No code, account, or preview permission survives. */
export async function takeShopInstall(): Promise<string | null> {
  if (claimed || defaultHandoverReaders.platform !== "android") return null;
  claimed = true;
  try {
    if (await AsyncStorage.getItem(key)) return null;
    const referrer = await defaultHandoverReaders.installReferrer();
    if (referrer == null) {
      claimed = false;
      return null;
    }
    await AsyncStorage.setItem(key, "1");
    return shopReferrer(referrer);
  } catch {
    // Play or local storage can be temporarily unavailable on first boot.
    claimed = false;
    return null;
  }
}
