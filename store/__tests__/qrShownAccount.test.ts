import AsyncStorage from "@react-native-async-storage/async-storage";
import { act } from "@testing-library/react-native";

import { useQrShown } from "@/store/expressReceipt";
import { useSession } from "@/store/session";
import { rehydrateQrRecord, RESTART_USER, restoreAccount, savedQrRecord } from "@/test/qrShownRestart";

// Review of #558 at a2742b1f: the saved QR record is the account's, and only a sign-out,
// another account or the attempt settling may take it away.
const stored = async () => JSON.parse((await AsyncStorage.getItem(useQrShown.persist.getOptions().name as string)) as string).state;
const SAVED = { "u1:order_1:first": 4350, "u2:order_9:first": 1000 };
const PROOFS = { "u1:order_1": { fileId: "f1", amountMinor: 4350 } };

beforeEach(() => act(() => useSession.setState({ user: null, signingOut: false })));

it("keeps the record when the same account signs in after hydration", async () => {
  await savedQrRecord(SAVED, PROOFS);
  await rehydrateQrRecord();
  await restoreAccount();
  expect(useQrShown.getState().shown["u1:order_1:first"]).toBe(4350);
  expect(useQrShown.getState().proofs["u1:order_1"]).toEqual(PROOFS["u1:order_1"]);
  expect((await stored()).shown["u1:order_1:first"]).toBe(4350);
});

it("keeps the record when the same account signs in before hydration, and writes nothing empty over it", async () => {
  await savedQrRecord(SAVED, PROOFS);
  await restoreAccount();
  useQrShown.getState().chooseCash("u1:order_1:first");
  expect((await stored()).shown["u1:order_1:first"]).toBe(4350);
  await rehydrateQrRecord();
  expect(useQrShown.getState().shown["u1:order_1:first"]).toBe(4350);
  expect(useQrShown.getState().proofs["u1:order_1"]).toEqual(PROOFS["u1:order_1"]);
  expect((await stored()).shown["u1:order_1:first"]).toBe(4350);
});

it("drops another account's record when a different account signs in", async () => {
  await savedQrRecord(SAVED, PROOFS);
  await rehydrateQrRecord();
  await restoreAccount({ ...RESTART_USER, id: "u2" });
  expect(useQrShown.getState().shown).toEqual({ "u2:order_9:first": 1000 });
  expect(useQrShown.getState().proofs).toEqual({});
  expect((await stored()).shown).toEqual({ "u2:order_9:first": 1000 });
});

it("drops another account's record when it signs in before hydration", async () => {
  await savedQrRecord(SAVED, PROOFS);
  await restoreAccount({ ...RESTART_USER, id: "u2" });
  await rehydrateQrRecord();
  expect(useQrShown.getState().shown).toEqual({ "u2:order_9:first": 1000 });
  expect(useQrShown.getState().proofs).toEqual({});
});

it("forgets everything on sign-out", async () => {
  await savedQrRecord(SAVED, PROOFS);
  await rehydrateQrRecord();
  await restoreAccount();
  await act(async () => useSession.setState({ signingOut: true, user: null }));
  expect(useQrShown.getState().shown).toEqual({});
  expect((await stored()).shown).toEqual({});
});
