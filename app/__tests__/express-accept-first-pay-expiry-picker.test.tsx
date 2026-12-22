import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, fireEvent, screen } from "@testing-library/react-native";
import { create } from "zustand";

import { AcceptFirstScreen } from "@/components/express/AcceptFirstScreen";
import type * as api from "@/lib/api";
import { setLiveOwner } from "@/lib/live";
import { resetServerClock } from "@/lib/serverClock";
import { usePickerResume } from "@/store/pickerResume";
import { acceptedOrder, FIXED_NOW, QR_OPTION, seedRequest } from "@/test/acceptFirstFixtures";
import { renderScreen } from "@/test/renderScreen";
import { setServiceFeeSwitch } from "@/test/serviceFeeSwitch";

const mockGetDocumentAsync = jest.fn();
const mockUploadFile = jest.fn();

jest.mock("expo-router", () => ({
  Stack: { Screen: () => null },
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), dismissTo: jest.fn() }),
}));
jest.mock("@/lib/nativeModules", () => ({
  ...jest.requireActual("@/lib/nativeModules"),
  getDocumentPickerNative: () => ({ getDocumentAsync: mockGetDocumentAsync }),
  getImagePickerNative: () => null,
}));
jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  uploadFile: (...args: unknown[]) => mockUploadFile(...args),
}));
jest.mock("@/lib/receiptOcrRecognize", () => ({ recognizeReceiptFromUri: () => new Promise(() => undefined) }));

// gridgo-client#548 review: the five minutes run out while the picker is open.
// The late screenshot is dropped, never uploaded, and the record goes. One press.

const KEY = "gridgo.client.pickerResume.v1";
// The screen's clock, as a store: a write re-renders where a rerender after a press would not.
const useClock = create<{ now: number }>(() => ({ now: FIXED_NOW }));
function Screen({ order }: { order: api.Order }) {
  const now = useClock((state) => state.now);
  return <AcceptFirstScreen order={order} previous={null} now={now} onResult={jest.fn()} onShowOrder={jest.fn()} />;
}

it("drops a screenshot that answers after the pay window closed", async () => {
  await AsyncStorage.clear();
  seedRequest();
  setServiceFeeSwitch(true);
  resetServerClock(0, true);
  setLiveOwner("u1");
  usePickerResume.setState({ owner: "u1", attempt: null, offer: null, offerOrder: null });
  let answer!: (result: unknown) => void;
  mockGetDocumentAsync.mockReturnValue(new Promise((resolve) => (answer = resolve)));
  const order = acceptedOrder([QR_OPTION]);

  await renderScreen(<Screen order={order} />);
  fireEvent.press(screen.getByRole("button", { name: "Add" }));
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 50));
  });
  expect(mockGetDocumentAsync).toHaveBeenCalledTimes(1);
  expect(await AsyncStorage.getItem(KEY)).not.toBeNull();

  // GRIDGO's payBy passes: the panel becomes "Time to pay ran out".
  await act(async () => {
    useClock.setState({ now: FIXED_NOW + 300_000 });
  });
  expect(await screen.findByText("Time to pay ran out")).toBeTruthy();

  await act(async () => {
    answer({ canceled: false, assets: [{ uri: "file:///cache/receipt.png", name: "receipt.png", mimeType: "image/png", size: 2048 }] });
    await new Promise((resolve) => setTimeout(resolve, 50));
  });
  expect(mockUploadFile).not.toHaveBeenCalled();
  expect(await AsyncStorage.getItem(KEY)).toBeNull();
  expect(usePickerResume.getState().attempt).toBeNull();
});
