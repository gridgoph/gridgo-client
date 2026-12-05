import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, renderHook, waitFor } from "@testing-library/react-native";
import { Platform } from "react-native";

import { usePaymentProof } from "@/hooks/usePaymentProof";
import { RECEIPT_PICK_LOST } from "@/lib/pickerResume";
import { createPaymentDraft } from "@/store/checkoutPayment";
import { usePickerResume } from "@/store/pickerResume";

/**
 * gridgo-client#548: Android closes GRIDGO behind the photo picker on the
 * Express pay panel. The restarted app comes back to the order and the
 * screenshot the photo picker kept is added as if the pick had returned.
 */

const mockLaunch = jest.fn();
const mockPending = jest.fn();
const mockGetDocumentAsync = jest.fn();
const mockUploadFile = jest.fn();

jest.mock("@/lib/nativeModules", () => ({
  FILE_PICKER_NEEDS_REBUILD: "rebuild",
  getDocumentPickerNative: () => ({ getDocumentAsync: mockGetDocumentAsync }),
  getImageLibraryNative: () => ({ launchImageLibraryAsync: mockLaunch, getPendingResultAsync: mockPending }),
}));

jest.mock("@/lib/api", () => ({
  uploadFile: (...args: unknown[]) => mockUploadFile(...args),
}));

jest.mock("@/lib/receiptOcrRecognize", () => ({
  recognizeReceiptFromUri: () => Promise.resolve({ text: "Ref No. 1234567890123", confidence: 90 }),
}));

const KEY = "gridgo.client.pickerResume.v1";
const usePayment = createPaymentDraft();
const SCREENSHOT = { uri: "file:///cache/ImagePicker/receipt.png", fileName: "receipt.png", mimeType: "image/png", fileSize: 2048 };

/** A new process: memory is gone, AsyncStorage is not. */
function restart() {
  usePickerResume.setState({ picking: false, restored: null, lost: null });
  usePayment.getState().reset();
}

describe("Express receipt after Android closes GRIDGO behind the picker", () => {
  beforeEach(async () => {
    jest.replaceProperty(Platform, "OS", "android");
    await AsyncStorage.clear();
    restart();
    usePickerResume.setState({ userId: "u1" });
    mockLaunch.mockReset();
    mockPending.mockReset();
    mockGetDocumentAsync.mockReset();
    mockUploadFile.mockReset();
    mockUploadFile.mockReturnValue({ done: Promise.resolve({ fileId: "file_receipt", originalFilename: "receipt.png" }), cancel: jest.fn() });
  });

  it("opens the photo picker only after the order is written down", async () => {
    let onDisk: string | null = null;
    mockLaunch.mockImplementation(async () => {
      onDisk = await AsyncStorage.getItem(KEY);
      return { canceled: false, assets: [SCREENSHOT] };
    });
    const { result } = await renderHook(() => usePaymentProof("ord_1", usePayment, "payment_proof", "ord_1"));
    await act(async () => {
      await result.current.pick();
    });

    expect(mockGetDocumentAsync).not.toHaveBeenCalled();
    expect(JSON.parse(onDisk as unknown as string)).toMatchObject({ kind: "express_receipt", orderId: "ord_1", userId: "u1" });
    await waitFor(() => expect(result.current.state.phase).toBe("stored"));
    expect(await AsyncStorage.getItem(KEY)).toBeNull();
  });

  it("adds the screenshot the photo picker kept for the restarted app", async () => {
    // The picker opens and Android ends the process before it answers.
    mockLaunch.mockReturnValue(new Promise(() => undefined));
    const first = await renderHook(() => usePaymentProof("ord_1", usePayment, "payment_proof", "ord_1"));
    void first.result.current.pick();
    await waitFor(() => expect(mockLaunch).toHaveBeenCalled());
    first.unmount();

    restart();
    expect(await usePickerResume.getState().take("u1")).toMatchObject({ orderId: "ord_1" });
    mockPending.mockResolvedValue({ canceled: false, assets: [SCREENSHOT] });

    const { result } = await renderHook(() => usePaymentProof("ord_1", usePayment, "payment_proof", "ord_1"));
    await waitFor(() => expect(result.current.state.phase).toBe("stored"));
    expect(result.current.state.fileId).toBe("file_receipt");
    expect(mockUploadFile).toHaveBeenCalledWith(
      expect.objectContaining({ uri: SCREENSHOT.uri, name: "receipt.png", mimeType: "image/png" }),
      "payment_proof",
      expect.any(Function),
      expect.anything(),
    );
    await waitFor(() => expect(usePayment.getState().reference).toBe("1234567890123"));
  });

  it("says the pick was lost when nothing came back, and never on another order", async () => {
    await usePickerResume.getState().open({ kind: "express_receipt", orderId: "ord_1" });
    restart();
    await usePickerResume.getState().take("u1");
    mockPending.mockResolvedValue(null);

    const other = await renderHook(() => usePaymentProof("ord_2", usePayment, "payment_proof", "ord_2"));
    expect(other.result.current.state.phase).toBe("empty");
    other.unmount();

    const { result } = await renderHook(() => usePaymentProof("ord_1", usePayment, "payment_proof", "ord_1"));
    await waitFor(() => expect(result.current.state.error).toBe(RECEIPT_PICK_LOST));
    expect(mockUploadFile).not.toHaveBeenCalled();
  });
});
