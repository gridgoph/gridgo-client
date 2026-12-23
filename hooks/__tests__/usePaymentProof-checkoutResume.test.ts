import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, renderHook, waitFor } from "@testing-library/react-native";
import { Platform } from "react-native";

import { usePaymentProof } from "@/hooks/usePaymentProof";
import { setLiveOwner } from "@/lib/live";
import { CHECKOUT_RECEIPT_LOST } from "@/lib/pickerResume";
import { useCart } from "@/store/cart";
import { createPaymentDraft } from "@/store/checkoutPayment";
import { usePickerResume } from "@/store/pickerResume";

/** Regular checkout's own receipt picker, saved for a restart on Android and untouched elsewhere. */

const mockExpoPick = jest.fn();
const mockUploadFile = jest.fn();
const mockPicker = { pick: jest.fn(), takeResult: jest.fn(async () => null), clearPending: jest.fn(async () => undefined), discard: jest.fn(async () => undefined) };

jest.mock("@/lib/nativeModules", () => ({
  FILE_PICKER_NEEDS_REBUILD: "rebuild",
  getDocumentPickerNative: () => ({ getDocumentAsync: mockExpoPick }),
  getImagePickerNative: () => null,
}));
jest.mock("@/lib/receiptPicker", () => ({ ...jest.requireActual("@/lib/receiptPicker"), asksReceiptSource: () => false }));
jest.mock("expo-modules-core", () => ({ ...jest.requireActual("expo-modules-core"), requireOptionalNativeModule: () => mockPicker }));
jest.mock("@/lib/api", () => ({ ...jest.requireActual("@/lib/api"), uploadFile: (...args: unknown[]) => mockUploadFile(...args) }));
jest.mock("@/lib/receiptOcrRecognize", () => ({ recognizeReceiptFromUri: () => new Promise(() => undefined) }));

const KEY = "gridgo.client.pickerResume.v1";
const usePayment = createPaymentDraft();
const URI = "file:///data/cache/gridgo-picker/pick1.tmp";
const ASSET = { uri: URI, name: "receipt.png", mimeType: "image/png", size: 2048 };
const platform = Platform.OS;
const checkout = (version = 4) => renderHook(() => usePaymentProof("cart_1", usePayment, "payment_proof", null, null, version));

beforeEach(async () => {
  await AsyncStorage.clear();
  usePayment.getState().reset();
  setLiveOwner("u1");
  useCart.setState({ hydrated: true, cartId: "cart_1", cart: { id: "cart_1", state: "draft", version: 4, lines: [] } as never });
  usePickerResume.setState({ owner: "u1", attempt: null, offer: null, offerOrder: null, recovered: null, checkout: null });
  mockExpoPick.mockReset();
  mockPicker.pick.mockReset();
  mockUploadFile.mockReset().mockReturnValue({ done: new Promise(() => undefined), cancel: jest.fn() });
});
afterEach(() => { Platform.OS = platform; });

it("on Android writes the basket, reference and amount down before the picker opens, and clears them on its answer", async () => {
  Platform.OS = "android";
  let onDisk: string | null = null;
  mockPicker.pick.mockImplementation(async () => {
    onDisk = await AsyncStorage.getItem(KEY);
    return { canceled: false, assets: [ASSET] };
  });
  const { result } = await checkout();
  await act(async () => {
    usePayment.getState().setReference("7310000130001");
    usePayment.getState().noteDue(61100, false);
  });
  await act(async () => { void result.current.pick(); });

  await waitFor(() => expect(mockUploadFile).toHaveBeenCalledTimes(1));
  expect(JSON.parse(onDisk as unknown as string)).toMatchObject({
    kind: "checkout_receipt", cartId: "cart_1", cartVersion: 4, reference: "7310000130001", askedMinor: 61100, userId: "u1",
  });
  await waitFor(async () => expect(await AsyncStorage.getItem(KEY)).toBeNull());
  expect(mockExpoPick).not.toHaveBeenCalled();
});

it("on iPhone picks as before and writes nothing down", async () => {
  Platform.OS = "ios";
  let onDisk: string | null = "unread";
  mockExpoPick.mockImplementation(async () => {
    onDisk = await AsyncStorage.getItem(KEY);
    return { canceled: false, assets: [ASSET] };
  });
  const { result } = await checkout();
  await act(async () => { void result.current.pick(); });
  await waitFor(() => expect(mockUploadFile).toHaveBeenCalledTimes(1));
  expect(onDisk).toBeNull();
  expect(mockPicker.pick).not.toHaveBeenCalled();
});

const handOver = (assets: unknown[], over = {}) =>
  usePickerResume.setState({
    checkout: { kind: "checkout_receipt", cartId: "cart_1", cartVersion: 4, reference: "7310000130001", askedMinor: 60000, attemptId: "pick_1", userId: "u1", at: Date.now(), assets, ...over } as never,
  });

it("fills the form after a restart: the file uploads, the reference and the amount it was paid against stay", async () => {
  mockUploadFile.mockReturnValue({ done: Promise.resolve({ fileId: "file_1", originalFilename: "receipt.png" }), cancel: jest.fn() });
  await act(async () => usePayment.getState().bind("cart_1"));
  usePayment.getState().noteDue(61100, false);
  handOver([ASSET]);
  const { result } = await checkout();

  await waitFor(() => expect(result.current.state).toMatchObject({ phase: "stored", fileId: "file_1", localUri: URI }));
  expect(result.current.returned).toBe(true);
  expect(usePayment.getState()).toMatchObject({ reference: "7310000130001", pickedForMinor: 60000 });
  expect(mockUploadFile).toHaveBeenCalledTimes(1);
});

it("says the receipt has to be added again when no file came back", async () => {
  handOver([]);
  const { result } = await checkout();
  await waitFor(() => expect(result.current.state).toMatchObject({ phase: "failed", error: CHECKOUT_RECEIPT_LOST }));
  expect(usePayment.getState().reference).toBe("7310000130001");
  expect(mockUploadFile).not.toHaveBeenCalled();
});

it("leaves another basket's receipt alone", async () => {
  handOver([ASSET], { cartId: "cart_9" });
  const { result } = await checkout();
  expect(result.current.state.phase).toBe("empty");
  expect(usePayment.getState().reference).toBe("");
  expect(mockUploadFile).not.toHaveBeenCalled();
});

it("never replaces a receipt or reference added since", async () => {
  await act(async () => usePayment.getState().bind("cart_1"));
  usePayment.getState().setReference("9014223118845");
  usePayment.getState().setProof({ phase: "stored", fileName: "new.png", fileId: "file_new", localUri: null, progress: 1, error: null });
  handOver([ASSET]);
  const { result } = await checkout();
  expect(result.current.state).toMatchObject({ phase: "stored", fileId: "file_new" });
  expect(usePayment.getState().reference).toBe("9014223118845");
  expect(mockUploadFile).not.toHaveBeenCalled();
});
