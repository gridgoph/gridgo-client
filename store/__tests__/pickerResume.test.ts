import AsyncStorage from "@react-native-async-storage/async-storage";
import { AppState } from "react-native";

import * as api from "@/lib/api";
import type { PickerResumeTarget } from "@/lib/pickerResume";
import { usePickerResume } from "@/store/pickerResume";
import { acceptedOrder, QR_OPTION } from "@/test/acceptFirstFixtures";

jest.mock("@/lib/api", () => ({ ...jest.requireActual("@/lib/api"), getOrder: jest.fn() }));

const KEY = "gridgo.client.pickerResume.v1";
const RECEIPT: PickerResumeTarget = { kind: "express_receipt", orderId: "order_1" };
const FILES: PickerResumeTarget = { kind: "express_files", fileIds: ["f1"], planPreset: null };

/** A new process: memory is gone, AsyncStorage is not. The session then names the account. */
function restart(owner = "u1") {
  usePickerResume.setState({ owner: null, attempt: null, offer: null, offerOrder: null, restored: null, filesNote: null });
  usePickerResume.getState().setOwner(owner);
}

/** Opens a picker whose answer never comes: Android ends the process behind it. */
async function killedBehindPicker(target: PickerResumeTarget) {
  expect(await usePickerResume.getState().begin(target)).toBeTruthy();
}

beforeEach(async () => {
  await AsyncStorage.clear();
  jest.mocked(api.getOrder).mockReset();
  restart();
});

it("is on disk before the picker opens, and only this attempt's answer removes it", async () => {
  const attempt = (await usePickerResume.getState().begin(FILES)) as string;
  expect(usePickerResume.getState().attempt).toBe(attempt);
  expect(JSON.parse((await AsyncStorage.getItem(KEY)) as string)).toMatchObject({ ...FILES, attemptId: attempt, userId: "u1" });

  await usePickerResume.getState().end("pick_someone_else");
  expect(await AsyncStorage.getItem(KEY)).not.toBeNull();
  await usePickerResume.getState().end(attempt);
  expect(usePickerResume.getState().attempt).toBeNull();
  expect(await AsyncStorage.getItem(KEY)).toBeNull();
});

it("opens one picker at a time: a second quick tap is refused and cannot clear the first one's step", async () => {
  const first = await usePickerResume.getState().begin(RECEIPT);
  expect(await usePickerResume.getState().begin(RECEIPT)).toBeNull();
  expect(JSON.parse((await AsyncStorage.getItem(KEY)) as string).attemptId).toBe(first);
});

it("lets the map back when GRIDGO is in front again, even if the picker never answers", async () => {
  await usePickerResume.getState().begin(RECEIPT);
  const listener = jest.mocked(AppState.addEventListener).mock.calls.map((call) => call[1]);
  for (const handler of listener) (handler as (state: string) => void)("active");
  expect(usePickerResume.getState().attempt).toBeNull();
  // The step stays written down: only the picker's answer removes it.
  expect(await AsyncStorage.getItem(KEY)).not.toBeNull();
});

it("offers a closed run's Files step once: two taps claim it once, and it is gone from disk first", async () => {
  await killedBehindPicker(FILES);
  restart();
  await usePickerResume.getState().load();
  expect(usePickerResume.getState().offer).toMatchObject(FILES);

  const [a, b] = await Promise.all([usePickerResume.getState().claim(), usePickerResume.getState().claim()]);
  expect([a, b].filter(Boolean)).toHaveLength(1);
  expect(await AsyncStorage.getItem(KEY)).toBeNull();
  expect(usePickerResume.getState().consumeFiles()).toMatchObject(FILES);
  expect(usePickerResume.getState().consumeFiles()).toBeNull();

  restart();
  await usePickerResume.getState().load();
  expect(usePickerResume.getState().offer).toBeNull();
});

it("does not open the step when the record could not be removed", async () => {
  await killedBehindPicker(FILES);
  restart();
  await usePickerResume.getState().load();
  jest.mocked(AsyncStorage.removeItem).mockRejectedValueOnce(new Error("disk"));
  expect(await usePickerResume.getState().claim()).toBeNull();
  expect(usePickerResume.getState().restored).toBeNull();
});

it("never offers another account's step, and forgets it", async () => {
  await killedBehindPicker(RECEIPT);
  restart("u2");
  await usePickerResume.getState().load();
  expect(usePickerResume.getState().offer).toBeNull();
  expect(await AsyncStorage.getItem(KEY)).toBeNull();
  expect(api.getOrder).not.toHaveBeenCalled();
});

it("reads the receipt's order again before offering it, and a sign-out during the read leaves nothing", async () => {
  await killedBehindPicker(RECEIPT);
  restart();
  let answer!: (order: api.Order) => void;
  jest.mocked(api.getOrder).mockReturnValue(new Promise((resolve) => (answer = resolve)));
  const loading = usePickerResume.getState().load();
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(api.getOrder).toHaveBeenCalledWith("order_1");

  usePickerResume.getState().signedOut();
  answer(acceptedOrder([QR_OPTION]));
  await loading;
  expect(usePickerResume.getState()).toMatchObject({ owner: null, offer: null, offerOrder: null });
  expect(await AsyncStorage.getItem(KEY)).toBeNull();
});

it("a dismissed card is gone for good", async () => {
  await killedBehindPicker(FILES);
  restart();
  await usePickerResume.getState().load();
  await usePickerResume.getState().dismiss();
  expect(usePickerResume.getState().offer).toBeNull();
  restart();
  await usePickerResume.getState().load();
  expect(usePickerResume.getState().offer).toBeNull();
});
