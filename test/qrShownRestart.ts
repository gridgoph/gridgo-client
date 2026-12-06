import AsyncStorage from "@react-native-async-storage/async-storage";
import { act } from "@testing-library/react-native";

import { useQrShown } from "@/store/expressReceipt";
import { useSession } from "@/store/session";

export const RESTART_USER = { id: "u1", email: "client@gridgo.local", name: "Client", role: "client" as const };

/** The phone's saved QR record for `u1`, as a launch finds it before anything in memory. */
export async function savedQrRecord(shown: Record<string, number>, proofs: Record<string, { fileId: string; amountMinor: number }> = {}) {
  const name = useQrShown.persist.getOptions().name as string;
  // Memory first (a fresh launch has nothing), then the phone's copy the launch will read.
  useQrShown.setState({ shown: {}, proofs: {}, cashChosen: {}, hydrated: false });
  await AsyncStorage.setItem(name, JSON.stringify({ state: { shown, proofs }, version: 0 }));
}

export const rehydrateQrRecord = () => act(async () => useQrShown.persist.rehydrate());

/** A normal launch restoring the same account: no user in memory, then the Clerk user. */
export async function restoreAccount(user = RESTART_USER) {
  await act(async () => {
    useSession.setState({ user: null, signingOut: false });
    useSession.getState().adoptClerkUser(user);
  });
}
