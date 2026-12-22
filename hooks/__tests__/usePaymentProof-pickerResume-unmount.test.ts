import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, renderHook } from "@testing-library/react-native";

import { usePaymentProof } from "@/hooks/usePaymentProof";
import { setLiveOwner } from "@/lib/live";
import { createPaymentDraft } from "@/store/checkoutPayment";
import { usePickerResume } from "@/store/pickerResume";

/** gridgo-client#548 review: the pay panel goes while its order is still being written down. */

const mockGetDocumentAsync = jest.fn();
const mockUploadFile = jest.fn();

jest.mock("@/lib/nativeModules", () => ({
  FILE_PICKER_NEEDS_REBUILD: "rebuild",
  getDocumentPickerNative: () => ({ getDocumentAsync: mockGetDocumentAsync }),
  getImagePickerNative: () => null,
}));
jest.mock("@/lib/api", () => ({ uploadFile: (...args: unknown[]) => mockUploadFile(...args) }));

const KEY = "gridgo.client.pickerResume.v1";
const usePayment = createPaymentDraft();

it("never opens the picker for a panel that unmounted before it launched, and leaves no record", async () => {
  await AsyncStorage.clear();
  setLiveOwner("u1");
  usePickerResume.setState({ owner: "u1", attempt: null, offer: null, offerOrder: null });

  const { result, unmount } = await renderHook(() => usePaymentProof("order_1", usePayment, "payment_proof", "order_1"));
  // The tap starts writing the order down; the panel goes before that wait ends.
  const picking = result.current.pick();
  await unmount();
  await act(async () => {
    await picking;
  });

  expect(mockGetDocumentAsync).not.toHaveBeenCalled();
  expect(mockUploadFile).not.toHaveBeenCalled();
  expect(usePickerResume.getState().attempt).toBeNull();
  expect(await AsyncStorage.getItem(KEY)).toBeNull();
});
