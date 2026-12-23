import AsyncStorage from "@react-native-async-storage/async-storage";

/**
 * Whether a client was signed in on this phone when it was last known.
 *
 * Only Clerk knows who is signed in, and it cannot say while it is unreachable.
 * This tells a signed-in client who opens the app then ("could not connect")
 * from a signed-out visitor, who gets the ordinary Welcome. It is a flag, never
 * an identity: it opens nothing and names nobody.
 */
const HELD = "gridgo.session.held.v1";

/** `unknown` until this version has once heard who is signed in, as after an update. */
export type HeldSession = "held" | "none" | "unknown";

export async function heldSession(): Promise<HeldSession> {
  const value = await AsyncStorage.getItem(HELD).catch(() => null);
  if (value === "1") return "held";
  return value === "0" ? "none" : "unknown";
}

export function markSessionHeld(held: boolean): void {
  void AsyncStorage.setItem(HELD, held ? "1" : "0").catch(() => undefined);
}
