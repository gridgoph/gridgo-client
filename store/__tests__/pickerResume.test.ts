import AsyncStorage from "@react-native-async-storage/async-storage";
import { AppState } from "react-native";

import * as api from "@/lib/api";
import { setLiveOwner } from "@/lib/live";
import type { PickerResumeTarget } from "@/lib/pickerResume";
import { resetServerClock } from "@/lib/serverClock";
import { usePickerResume } from "@/store/pickerResume";
import { acceptedOrder, QR_OPTION } from "@/test/acceptFirstFixtures";

jest.mock("@/lib/api", () => ({ ...jest.requireActual("@/lib/api"), getOrder: jest.fn() }));

const KEY = "gridgo.client.pickerResume.v1";
const RECEIPT: PickerResumeTarget = { kind: "express_receipt", orderId: "order_1" };

/** The session's identity subscriber, as it runs on a launch or a sign-in. */
function signIn(owner: string | null) {
  setLiveOwner(owner);
  usePickerResume.getState().setOwner(owner);
}

/** A new process: memory is gone, AsyncStorage is not. Then the session restores `owner`. */
function restart(owner = "u1") {
  signIn(null);
  usePickerResume.setState({ owner: null, attempt: null, offer: null, offerOrder: null });
  signIn(owner);
}

/** Opens the picker and Android ends the process before it answers. */
async function killedBehindPicker() {
  const attempt = await usePickerResume.getState().begin(RECEIPT);
  expect(attempt).toBeTruthy();
  usePickerResume.getState().launched(attempt as string);
}

function foreground() {
  for (const call of jest.mocked(AppState.addEventListener).mock.calls) (call[1] as (state: string) => void)("active");
}

beforeEach(async () => {
  await AsyncStorage.clear();
  jest.mocked(api.getOrder).mockReset();
  jest.mocked(api.getOrder).mockResolvedValue(acceptedOrder([QR_OPTION]));
  resetServerClock(0, true);
  restart();
});

it("is on disk before the picker opens, and only that attempt's answer removes it", async () => {
  const attempt = (await usePickerResume.getState().begin(RECEIPT)) as string;
  expect(JSON.parse((await AsyncStorage.getItem(KEY)) as string)).toMatchObject({ ...RECEIPT, attemptId: attempt, userId: "u1" });
  await usePickerResume.getState().settled("pick_someone_else");
  expect(await AsyncStorage.getItem(KEY)).not.toBeNull();
  await usePickerResume.getState().settled(attempt);
  expect(usePickerResume.getState().attempt).toBeNull();
  expect(await AsyncStorage.getItem(KEY)).toBeNull();
});

it("opens one picker at a time: a second quick tap is refused and cannot clear the first one's record", async () => {
  const first = await usePickerResume.getState().begin(RECEIPT);
  expect(await usePickerResume.getState().begin(RECEIPT)).toBeNull();
  expect(JSON.parse((await AsyncStorage.getItem(KEY)) as string).attemptId).toBe(first);
});

it("refuses to open the picker when the account changed while the order was being written", async () => {
  const opening = usePickerResume.getState().begin(RECEIPT);
  signIn(null);
  signIn("u2");
  expect(await opening).toBeNull();
  expect(usePickerResume.getState().attempt).toBeNull();
  expect(await AsyncStorage.getItem(KEY)).toBeNull();
});

it("a return to the foreground ends a launched picker, never one still being prepared", async () => {
  const attempt = (await usePickerResume.getState().begin(RECEIPT)) as string;
  foreground();
  expect(usePickerResume.getState().attempt?.id).toBe(attempt);
  usePickerResume.getState().launched(attempt);
  foreground();
  expect(usePickerResume.getState().attempt).toBeNull();
  // The record stays: only the picker's answer removes it.
  expect(await AsyncStorage.getItem(KEY)).not.toBeNull();
});

it("offers a closed run's payment once: two taps claim it once, after it is gone from disk", async () => {
  await killedBehindPicker();
  restart();
  await usePickerResume.getState().load();
  expect(usePickerResume.getState().offer).toMatchObject(RECEIPT);

  const [a, b] = await Promise.all([usePickerResume.getState().claim(), usePickerResume.getState().claim()]);
  expect([a, b].filter(Boolean)).toHaveLength(1);
  expect(await AsyncStorage.getItem(KEY)).toBeNull();

  restart();
  await usePickerResume.getState().load();
  expect(usePickerResume.getState().offer).toBeNull();
});

it("checks the order again on the tap: paid elsewhere meanwhile, nothing opens and the record goes", async () => {
  await killedBehindPicker();
  restart();
  await usePickerResume.getState().load();
  jest.mocked(api.getOrder).mockResolvedValue({ ...acceptedOrder([QR_OPTION]), state: "initial_payment_review" });
  expect(await usePickerResume.getState().claim()).toBeNull();
  expect(usePickerResume.getState().offer).toBeNull();
  expect(await AsyncStorage.getItem(KEY)).toBeNull();
});

it("checks the record's age on the tap too", async () => {
  await killedBehindPicker();
  restart();
  await usePickerResume.getState().load();
  const now = jest.spyOn(Date, "now").mockReturnValue(Date.now() + 31 * 60 * 1000);
  expect(await usePickerResume.getState().claim()).toBeNull();
  now.mockRestore();
  expect(await AsyncStorage.getItem(KEY)).toBeNull();
});

it("does not open the order when the record could not be removed", async () => {
  await killedBehindPicker();
  restart();
  await usePickerResume.getState().load();
  jest.mocked(AsyncStorage.removeItem).mockRejectedValueOnce(new Error("disk"));
  expect(await usePickerResume.getState().claim()).toBeNull();
});

it("never offers another account's payment, and forgets it", async () => {
  await killedBehindPicker();
  restart("u2");
  await usePickerResume.getState().load();
  expect(usePickerResume.getState().offer).toBeNull();
  expect(await AsyncStorage.getItem(KEY)).toBeNull();
  expect(api.getOrder).not.toHaveBeenCalled();
});

it("a read under way cannot bring the offer back after a sign-out, even for the same account", async () => {
  await killedBehindPicker();
  restart();
  let answer!: (order: api.Order) => void;
  jest.mocked(api.getOrder).mockReturnValue(new Promise((resolve) => (answer = resolve)));
  const loading = usePickerResume.getState().load();
  await new Promise((resolve) => setTimeout(resolve, 0));

  usePickerResume.getState().signedOut();
  signIn(null);
  signIn("u1");
  answer(acceptedOrder([QR_OPTION]));
  await loading;
  expect(usePickerResume.getState()).toMatchObject({ owner: "u1", offer: null, offerOrder: null });
  expect(await AsyncStorage.getItem(KEY)).toBeNull();
});
