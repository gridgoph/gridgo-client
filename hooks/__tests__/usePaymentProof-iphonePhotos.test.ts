import { act, renderHook } from "@testing-library/react-native";
import { ActionSheetIOS, Platform } from "react-native";

import { usePaymentProof } from "@/hooks/usePaymentProof";
import { setLiveOwner } from "@/lib/live";
import { forgetPreparedPhotos } from "@/lib/upload/compress";
import { useCheckoutPayment } from "@/store/checkoutPayment";

/** On iPhone the document picker is Files, which cannot reach Photos (rel731 I4). */

const mockFiles = jest.fn();
const mockPhotos = jest.fn();
const mockUpload = jest.fn();
const mockResize = jest.fn();
let mockHasPhotos = true;
jest.mock("@/lib/nativeModules", () => ({
  FILE_PICKER_NEEDS_REBUILD: "rebuild",
  getDocumentPickerNative: () => ({ getDocumentAsync: mockFiles }),
  getImagePickerNative: () => (mockHasPhotos ? { launchImageLibraryAsync: mockPhotos } : null),
  getFileSystemLegacyNative: () => null,
  getImageManipulatorNative: () => ({
    SaveFormat: { JPEG: "jpeg" },
    ImageManipulator: {
      manipulate: () => {
        const render = { renderAsync: async () => ({ width: 6000, height: 8000, saveAsync: async () => ({ uri: "file:///small.jpg" }) }) };
        return { ...render, resize: (target: unknown) => { mockResize(target); return render; } };
      },
    },
  }),
}));
jest.mock("@/lib/api", () => ({
  ApiError: class extends Error {},
  uploadFile: (...args: unknown[]) => mockUpload(...args),
}));
jest.mock("@/lib/receiptOcrRecognize", () => ({ recognizeReceiptFromUri: jest.fn(async () => ({ text: "", confidence: 0 })) }));

const MIB = 1024 * 1024;
const photo = (over = {}) => ({ canceled: false, assets: [{ uri: "file:///p.png", fileName: "IMG_1.PNG", mimeType: "image/png", fileSize: 400_000, width: 1, height: 1, ...over }] });
let choose: (index: number) => void;
const sheet = jest.spyOn(ActionSheetIOS, "showActionSheetWithOptions");
const dismiss = jest.spyOn(ActionSheetIOS, "dismissActionSheet");
const os = Platform.OS;

beforeEach(() => {
  jest.clearAllMocks();
  forgetPreparedPhotos();
  mockHasPhotos = true;
  Platform.OS = "ios";
  setLiveOwner("u1");
  useCheckoutPayment.getState().reset();
  sheet.mockImplementation((_options, done) => { choose = done as never; });
  dismiss.mockImplementation(() => undefined);
  mockPhotos.mockResolvedValue(photo());
  mockFiles.mockResolvedValue({ canceled: false, assets: [{ uri: "file:///f.jpg", name: "f.jpg", mimeType: "image/jpeg", size: 1200 }] });
  mockUpload.mockReturnValue({ done: Promise.resolve({ fileId: "file_1", originalFilename: "r.jpg" }), cancel: jest.fn() });
});
afterEach(() => { Platform.OS = os; });

const show = () => renderHook(() => usePaymentProof("cart_1"));
type Hook = Awaited<ReturnType<typeof show>>;
async function open({ result }: Hook) {
  let picking!: Promise<void>;
  await act(async () => { picking = result.current.pick(); });
  return async (index: number) => act(async () => { choose(index); await picking; });
}
const sent = () => mockUpload.mock.calls[0][0] as { uri: string; name: string; mimeType: string };

it("offers Photos first and Files second, and asks for no permission", async () => {
  const answer = await open(await show());
  expect(sheet.mock.calls[0][0]).toMatchObject({ options: ["Photos", "Files", "Cancel"], cancelButtonIndex: 2 });
  expect(mockPhotos).not.toHaveBeenCalled();
  await answer(0);
  // Editing would open the older picker, which needs access to the whole library.
  expect(mockPhotos).toHaveBeenCalledWith(expect.objectContaining({ allowsEditing: false, mediaTypes: ["images"] }));
  expect(mockFiles).not.toHaveBeenCalled();
  expect(sent()).toMatchObject({ uri: "file:///p.png", name: "IMG_1.PNG", mimeType: "image/png" });
  expect(useCheckoutPayment.getState().proof).toMatchObject({ phase: "stored", fileId: "file_1" });
});

it("still picks a receipt that is only in Files", async () => {
  await (await open(await show()))(1);
  expect(mockPhotos).not.toHaveBeenCalled();
  expect(sent().uri).toBe("file:///f.jpg");
});

it("Cancel leaves the receipt already added, and the next try works", async () => {
  const hook = await show();
  await (await open(hook))(1);
  await (await open(hook))(2);
  expect(useCheckoutPayment.getState().proof).toMatchObject({ phase: "stored", fileId: "file_1" });
  mockPhotos.mockResolvedValueOnce({ canceled: true, assets: null });
  await (await open(hook))(0);
  expect(useCheckoutPayment.getState().proof.fileId).toBe("file_1");
  await (await open(hook))(0);
  expect(mockUpload).toHaveBeenCalledTimes(2);
});

it("ties the receipt to the amount due at the tap, not one that came while choosing; a new try reads it again", async () => {
  const hook = await show();
  const store = useCheckoutPayment.getState();
  store.noteDue(10_000, false);
  const first = await open(hook);
  store.noteDue(12_000, false);
  await first(0);
  store.noteReceiptAmount("file_1", 12_000);
  expect(useCheckoutPayment.getState().receiptAmounts.file_1).toBe(10_000);

  mockUpload.mockReturnValue({ done: Promise.resolve({ fileId: "file_2" }), cancel: jest.fn() });
  await (await open(hook))(2);
  const again = await open(hook);
  store.noteDue(15_000, false);
  await again(0);
  store.noteReceiptAmount("file_2", 15_000);
  expect(useCheckoutPayment.getState().receiptAmounts.file_2).toBe(12_000);
});

it.each([
  ["a HEIC photo", { fileName: "IMG_2.HEIC", mimeType: "image/heic", fileSize: 300_000 }, "IMG_2.jpg"],
  ["a photo over 15 MB", { fileName: "IMG_3.jpg", mimeType: "image/jpeg", fileSize: 24 * MIB }, "IMG_3.jpg"],
  ["a type GRIDGO does not take", { fileName: "scan.tiff", mimeType: "image/tiff", fileSize: 300_000 }, "scan.tiff.jpg"],
  ["a picture of no stated type", { fileName: null, mimeType: undefined, fileSize: undefined }, "receipt.jpg"],
])("sends %s as a smaller JPEG", async (_what, over, name) => {
  mockPhotos.mockResolvedValue(photo(over));
  await (await open(await show()))(0);
  expect(mockResize).toHaveBeenCalledWith({ height: 2048 });
  expect(sent()).toMatchObject({ uri: "file:///small.jpg", name, mimeType: "image/jpeg" });
  expect(useCheckoutPayment.getState().proof.phase).toBe("stored");
});

it("says so when the photo cannot be read", async () => {
  mockPhotos.mockRejectedValue(new Error("FailedToReadImage"));
  await (await open(await show()))(0);
  expect(useCheckoutPayment.getState().proof).toMatchObject({ phase: "failed", error: "That file could not be read. Try picking it again." });
});

it("asks once for two taps, and closes with its form", async () => {
  const hook = await show();
  let picking!: Promise<void>;
  await act(async () => { picking = hook.result.current.pick(); void hook.result.current.pick(); });
  expect(sheet).toHaveBeenCalledTimes(1);
  await hook.unmount();
  await picking;
  expect(dismiss).toHaveBeenCalledTimes(1);
  expect(mockPhotos).not.toHaveBeenCalled();
  expect(mockFiles).not.toHaveBeenCalled();
});

it("opens nothing when the time to pay an Express order ended while it asked", async () => {
  const now = jest.spyOn(Date, "now");
  const start = 1_800_000_000_000;
  now.mockReturnValue(start);
  const payBy = new Date(start + 60_000).toISOString();
  const answer = await open(await renderHook(() => usePaymentProof("order_1", useCheckoutPayment, "payment_proof", "order_1", payBy)));
  expect(sheet).toHaveBeenCalledTimes(1);
  now.mockReturnValue(start + 61_000);
  await answer(0);
  expect(mockPhotos).not.toHaveBeenCalled();
  expect(mockUpload).not.toHaveBeenCalled();
  now.mockRestore();
});

it("opens nothing for another account", async () => {
  const answer = await open(await show());
  setLiveOwner("u2");
  await answer(0);
  expect(mockPhotos).not.toHaveBeenCalled();
});

it.each([["Android", "android", true], ["web", "web", true], ["an iPhone build without the photo picker", "ios", false]])(
  "%s goes straight to its own picker", async (_what, platform, photos) => {
    Platform.OS = platform as typeof Platform.OS;
    mockHasPhotos = photos;
    const { result } = await show();
    await act(async () => { await result.current.pick(); });
    expect(sheet).not.toHaveBeenCalled();
    expect(mockPhotos).not.toHaveBeenCalled();
    expect(mockFiles).toHaveBeenCalledTimes(1);
  });
