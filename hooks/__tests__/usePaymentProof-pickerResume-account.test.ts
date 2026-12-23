import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, renderHook } from "@testing-library/react-native";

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

beforeEach(async () => {
  await AsyncStorage.clear();
  usePayment.getState().reset();
  setLiveOwner("u1");
  usePickerResume.setState({ owner: "u1", attempt: null, offer: null, offerOrder: null });
  mockGetDocumentAsync.mockReset();
  mockUploadFile.mockReset();
});

it("opens no picker when the account changed while the order was being written", async () => {
  const { result } = await renderHook(() => usePaymentProof("order_1", usePayment, "payment_proof", "order_1"));
  await act(async () => {
    const picking = result.current.pick();
    setLiveOwner(null);
    setLiveOwner("u2");
    await picking;
  });
  expect(mockGetDocumentAsync).not.toHaveBeenCalled();
  expect(await AsyncStorage.getItem(KEY)).toBeNull();
});
