import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, renderHook, waitFor } from "@testing-library/react-native";

import { usePaymentProof } from "@/hooks/usePaymentProof";
import { setLiveOwner } from "@/lib/live";
import { createPaymentDraft } from "@/store/checkoutPayment";
import { usePickerResume } from "@/store/pickerResume";

/** gridgo-client#548: the Express receipt's record lives exactly as long as its picker. */

const mockGetDocumentAsync = jest.fn();
const mockUploadFile = jest.fn();

jest.mock("@/lib/nativeModules", () => ({
  FILE_PICKER_NEEDS_REBUILD: "rebuild",
  getDocumentPickerNative: () => ({ getDocumentAsync: mockGetDocumentAsync }),
  getImagePickerNative: () => null,
}));
jest.mock("@/lib/api", () => ({ uploadFile: (...args: unknown[]) => mockUploadFile(...args) }));
jest.mock("@/lib/receiptOcrRecognize", () => ({ recognizeReceiptFromUri: () => new Promise(() => undefined) }));

const KEY = "gridgo.client.pickerResume.v1";
const usePayment = createPaymentDraft();
const SCREENSHOT = { canceled: false, assets: [{ uri: "file:///cache/receipt.png", name: "receipt.png", mimeType: "image/png", size: 2048 }] };

beforeEach(async () => {
  await AsyncStorage.clear();
  usePayment.getState().reset();
  setLiveOwner("u1");
  usePickerResume.setState({ owner: "u1", attempt: null, offer: null, offerOrder: null });
  mockGetDocumentAsync.mockReset();
  mockUploadFile.mockReset();
});

it("writes the order before the picker and removes it when the picker answers, before the upload ends", async () => {
  let onDisk: string | null = null;
  mockGetDocumentAsync.mockImplementation(async () => {
    onDisk = await AsyncStorage.getItem(KEY);
    return SCREENSHOT;
  });
  // The upload never finishes: the record must already be gone.
  mockUploadFile.mockReturnValue({ done: new Promise(() => undefined), cancel: jest.fn() });

  const { result } = await renderHook(() => usePaymentProof("order_1", usePayment, "payment_proof", "order_1"));
  void act(() => {
    void result.current.pick();
  });

  await waitFor(() => expect(mockUploadFile).toHaveBeenCalledTimes(1));
  expect(JSON.parse(onDisk as unknown as string)).toMatchObject({ kind: "express_receipt", orderId: "order_1", userId: "u1" });
  await waitFor(async () => expect(await AsyncStorage.getItem(KEY)).toBeNull());
  expect(usePickerResume.getState().attempt).toBeNull();
});
