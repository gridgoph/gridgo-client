import { act, fireEvent, renderHook, screen, waitFor } from "@testing-library/react-native";

import { FilesStep } from "@/components/express/FilesStep";
import { usePaymentProof } from "@/hooks/usePaymentProof";
import { setLiveOwner } from "@/lib/live";
import { createPaymentDraft } from "@/store/checkoutPayment";
import { useExpress } from "@/store/express";
import { usePickerResume } from "@/store/pickerResume";
import { renderScreen } from "@/test/renderScreen";

const mockDiscard = jest.fn();
const mockPick = jest.fn();
const mockUpload = jest.fn();
const mockRead = jest.fn();

jest.mock("expo-router", () => ({ useRouter: () => ({ push: jest.fn() }) }));
jest.mock("@/lib/expressPicker", () => ({
  ...jest.requireActual("@/lib/expressPicker"),
  androidPicker: () => ({ pick: mockPick }),
  discardPickerCopy: (uri: string) => mockDiscard(uri),
}));
jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  uploadFile: (...args: unknown[]) => mockUpload(...args),
}));
jest.mock("@/lib/receiptOcrRecognize", () => ({ recognizeReceiptFromUri: () => mockRead() }));

const file = { uri: "file:///data/user/0/example/cache/gridgo-picker/pick123.tmp", name: "proof.png", mimeType: "image/png", size: 4096 };
const usePayment = createPaymentDraft();
const useProof = () => usePaymentProof("order_1", usePayment, "payment_proof", "order_1");

beforeEach(() => {
  setLiveOwner("u1");
  usePickerResume.getState().setOwner("u1");
  useExpress.getState().reset();
  usePayment.getState().reset();
  mockDiscard.mockClear();
  mockPick.mockReset().mockResolvedValue({ canceled: false, assets: [file] });
  mockUpload.mockReset().mockImplementation(() => ({ cancel: jest.fn(), done: Promise.resolve({ fileId: "stored" }) }));
  mockRead.mockReset().mockResolvedValue({ text: "", confidence: 0 });
});

it("keeps the screenshot while OCR is reading it, then drops it after a successful upload", async () => {
  let finish!: () => void;
  mockRead.mockImplementation(() => new Promise((resolve) => { finish = () => resolve({ text: "", confidence: 0 }); }));
  const { result } = await renderHook(useProof);
  await act(async () => result.current.pick());
  expect(usePayment.getState().proof).toMatchObject({ phase: "stored", localUri: null });
  expect(mockDiscard).not.toHaveBeenCalledWith(file.uri);
  await act(async () => finish());
  expect(mockDiscard).toHaveBeenCalledWith(file.uri);
});

it("drops an oversized screenshot without uploading it", async () => {
  mockPick.mockResolvedValue({ canceled: false, assets: [{ ...file, size: 100 * 1024 * 1024 }] });
  const { result } = await renderHook(useProof);
  await act(async () => result.current.pick());
  expect(mockDiscard).toHaveBeenCalledWith(file.uri);
  expect(mockUpload).not.toHaveBeenCalled();
});

it("keeps a failed screenshot for retry until the form resets", async () => {
  mockUpload.mockImplementation(() => ({ cancel: jest.fn(), done: Promise.reject(new Error("offline")) }));
  const { result } = await renderHook(useProof);
  await act(async () => result.current.pick());
  expect(usePayment.getState().proof.phase).toBe("failed");
  expect(mockDiscard).not.toHaveBeenCalledWith(file.uri);
  await act(async () => result.current.reset());
  expect(mockDiscard).toHaveBeenCalledWith(file.uri);
});

it("explains a receipt read failure after opening the picker", async () => {
  mockPick.mockResolvedValue({ failed: true });
  const { result } = await renderHook(useProof);
  await act(async () => result.current.pick());
  expect(usePayment.getState().proof.error).toBe("That file could not be read. Try picking it again.");
});

it("discards refused documents and keeps retryable ones only until dismissal", async () => {
  const store = useExpress.getState();
  store.upload({ ...file, size: 99 * 1024 * 1024 });
  expect(mockDiscard).toHaveBeenCalledWith(file.uri);
  mockDiscard.mockClear();
  mockUpload.mockImplementation(() => ({ cancel: jest.fn(), done: Promise.reject(new Error("offline")) }));
  store.upload(file);
  await waitFor(() => expect(useExpress.getState().uploads[1].error).toBeTruthy());
  expect(mockDiscard).not.toHaveBeenCalledWith(file.uri);
  store.dismissUpload(useExpress.getState().uploads[1].key);
  expect(mockDiscard).toHaveBeenCalledWith(file.uri);
});

it("drops an in-flight document when the Files draft is reset", () => {
  useExpress.getState().upload(file);
  useExpress.getState().reset();
  expect(mockDiscard).toHaveBeenCalledWith(file.uri);
});

it("explains a document read failure after opening the picker", async () => {
  mockPick.mockResolvedValue({ failed: true });
  await renderScreen(<FilesStep />);
  await fireEvent.press(screen.getByRole("button", { name: "This phone" }));
  expect(await screen.findByText("That file could not be read. Try picking it again.")).toBeTruthy();
});
