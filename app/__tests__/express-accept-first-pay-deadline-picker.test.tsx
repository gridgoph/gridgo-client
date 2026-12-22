import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, fireEvent, screen } from "@testing-library/react-native";

import { AcceptFirstScreen } from "@/components/express/AcceptFirstScreen";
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

// gridgo-client#548 final review: GRIDGO's payBy passes while the picker is open and
// the screenshot arrives before the screen's next one-second clock render. It is
// dropped, never uploaded, and the record goes. One press.

const KEY = "gridgo.client.pickerResume.v1";

it("drops a screenshot that arrives after payBy but before the clock redraws", async () => {
  await AsyncStorage.clear();
  seedRequest();
  setServiceFeeSwitch(true);
  resetServerClock(0, true);
  setLiveOwner("u1");
  usePickerResume.setState({ owner: "u1", attempt: null, offer: null, offerOrder: null });
  let answer!: (result: unknown) => void;
  mockGetDocumentAsync.mockReturnValue(new Promise((resolve) => (answer = resolve)));
  const order = acceptedOrder([QR_OPTION]);

  // The screen's `now` never moves: no clock render happens in this test.
  await renderScreen(<AcceptFirstScreen order={order} previous={null} now={FIXED_NOW} onResult={jest.fn()} onShowOrder={jest.fn()} />);
  fireEvent.press(screen.getByRole("button", { name: "Add" }));
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 50));
  });
  expect(mockGetDocumentAsync).toHaveBeenCalledTimes(1);

  // GRIDGO's time moves past payBy (292 s after FIXED_NOW in the fixture).
  resetServerClock(FIXED_NOW + 300_000 - Date.now(), true);
  await act(async () => {
    answer({ canceled: false, assets: [{ uri: "file:///cache/receipt.png", name: "receipt.png", mimeType: "image/png", size: 2048 }] });
    await new Promise((resolve) => setTimeout(resolve, 50));
  });

  // Still the pay form on screen: the drop came from GRIDGO's time, not from a render.
  expect(screen.getByText("Add your receipt")).toBeTruthy();
  expect(mockUploadFile).not.toHaveBeenCalled();
  expect(await AsyncStorage.getItem(KEY)).toBeNull();
  expect(usePickerResume.getState().attempt).toBeNull();
  resetServerClock(0, true);
});
