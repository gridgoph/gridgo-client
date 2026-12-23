import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, renderHook, waitFor } from "@testing-library/react-native";
import { Platform } from "react-native";

import { usePaymentProof } from "@/hooks/usePaymentProof";
import { useReceiptAmount } from "@/hooks/useReceiptAmount";
import { receiptIsShort } from "@/lib/totalChanged";
import { setLiveOwner } from "@/lib/live";
import { CHECKOUT_RECEIPT_LOST } from "@/lib/pickerResume";
import { useBasketQr } from "@/store/basketQr";
import { useCart } from "@/store/cart";
import { createPaymentDraft, useCheckoutPayment } from "@/store/checkoutPayment";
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

const KEY = "gridgo.client.pickerResume.checkout.v1";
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
  usePickerResume.setState({ owner: "u1", attempt: null, offer: null, offerOrder: null, recovered: null, checkout: null, checkoutOffer: null });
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

/** Checkout's own draft and amounts, as its screen uses them. */
const payForm = (dueMinor: number) =>
  renderHook(({ due, qrOpen }: { due: number; qrOpen: boolean }) => {
    const proof = usePaymentProof("cart_1", useCheckoutPayment, "payment_proof", null, null, 4);
    return { proof, paidMinor: useReceiptAmount(useCheckoutPayment, proof.state.fileId, due, qrOpen) };
  }, { initialProps: { due: dueMinor, qrOpen: false } });

/** The QR was shown for 600.00, then Android ended the app behind the picker with `answer` on its way. */
async function restartAfterQr(answer: unknown) {
  Platform.OS = "android";
  useCheckoutPayment.getState().reset();
  useCheckoutPayment.getState().bind("cart_1");
  useCheckoutPayment.getState().noteDue(60000, true);
  useCheckoutPayment.getState().noteDue(61100, false);
  mockPicker.pick.mockReturnValueOnce(new Promise(() => undefined));
  const before = await payForm(61100);
  await act(async () => { void before.result.current.proof.pick(); });
  await waitFor(() => expect(mockPicker.pick).toHaveBeenCalledTimes(1));
  await before.unmount();
  // The new process: only the phone's storage is left.
  useCheckoutPayment.setState(useCheckoutPayment.getInitialState());
  usePickerResume.setState({ attempt: null });
  mockPicker.takeResult.mockResolvedValueOnce(answer as never);
  let sent = 0;
  mockUploadFile.mockImplementation(() => ({ done: Promise.resolve({ fileId: `file_${++sent}`, originalFilename: "receipt.png" }), cancel: jest.fn() }));
  mockPicker.pick.mockResolvedValue({ canceled: false, assets: [ASSET] });
  await usePickerResume.getState().load();
}

it.each([
  ["from the Home card", async () => { await usePickerResume.getState().claimCheckout(); }],
  ["from the basket, past the card", async () => undefined],
  ["after closing the card", async () => { await usePickerResume.getState().dismissCheckout(); }],
  ["after the basket changed", async () => {
    useCart.setState({ cart: { id: "cart_1", state: "draft", version: 5, lines: [] } as never });
    await usePickerResume.getState().claimCheckout();
  }],
])("a receipt chosen again is still for the amount its QR showed: %s", async (_name, open) => {
  await restartAfterQr(null);
  await open();
  const { result, rerender } = await payForm(61100);
  await act(async () => { await result.current.proof.pick(); });
  await waitFor(() => expect(result.current.paidMinor).toBe(60000));
  expect(receiptIsShort(result.current.paidMinor, 61100)).toBe(true);

  // Only a new QR asks for the new amount.
  await rerender({ due: 61100, qrOpen: true });
  await rerender({ due: 61100, qrOpen: false });
  await act(async () => { await result.current.proof.pick(); });
  await waitFor(() => expect(result.current.paidMinor).toBe(61100));
});

it("a returned receipt, and another chosen in its place, are both for the amount the QR showed", async () => {
  await restartAfterQr({ canceled: false, assets: [ASSET] });
  usePickerResume.getState().openRecovered();
  const { result } = await payForm(61100);
  await waitFor(() => expect(result.current.proof.state.fileId).toBe("file_1"));
  await waitFor(() => expect(result.current.paidMinor).toBe(60000));
  await act(async () => { await result.current.proof.pick(); });
  await waitFor(() => expect(result.current.proof.state.fileId).toBe("file_2"));
  expect(result.current.paidMinor).toBe(60000);
});

/** The process ends wherever it is, and the next one reads the phone again. Only storage is carried over. */
async function endProcess(answer: unknown = null) {
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
  const saved = await AsyncStorage.multiGet(await AsyncStorage.getAllKeys());
  useCheckoutPayment.setState(useCheckoutPayment.getInitialState());
  useBasketQr.setState({ row: null });
  usePickerResume.setState({ attempt: null, offer: null, offerOrder: null, recovered: null, checkout: null, checkoutOffer: null });
  await AsyncStorage.clear();
  await AsyncStorage.multiSet(saved.filter((entry): entry is [string, string] => entry[1] !== null));
  await useBasketQr.persist.rehydrate();
  mockPicker.takeResult.mockResolvedValueOnce(answer as never);
  await usePickerResume.getState().load();
}

/** Checkout from the basket, with a QR opened at each amount in turn, then left. */
async function showQr(...amounts: number[]) {
  const view = await payForm(amounts[0]);
  for (const due of amounts) {
    await view.rerender({ due, qrOpen: true });
    await view.rerender({ due, qrOpen: false });
  }
  await view.unmount();
}

async function pickedAt(due: number) {
  const { result, unmount } = await payForm(due);
  await act(async () => { await result.current.proof.pick(); });
  await waitFor(() => expect(result.current.paidMinor).not.toBeNull());
  const paid = result.current.paidMinor;
  await unmount();
  return paid;
}

it("the QR opened last wins over a waiting offer, through a second and a third restart", async () => {
  await restartAfterQr(null);
  expect(usePickerResume.getState().checkoutOffer).not.toBeNull();
  await showQr(61100);
  await endProcess();
  expect(usePickerResume.getState().checkoutOffer).not.toBeNull();
  await endProcess();
  expect(await pickedAt(61100)).toBe(61100);
});

it("a new QR for a lower total wins the same way, and an older, larger payment still passes", async () => {
  await restartAfterQr(null);
  await showQr(58000);
  await endProcess();
  const paid = await pickedAt(58000);
  expect(paid).toBe(58000);
  expect(receiptIsShort(paid, 58000)).toBe(false);
  // And it goes up again before the receipt is chosen again.
  await endProcess();
  expect(receiptIsShort(await pickedAt(61100), 61100)).toBe(true);
});

it("a QR opened with no offer waiting is remembered through restarts", async () => {
  await restartAfterQr({ canceled: false, assets: [ASSET] });
  await usePickerResume.getState().signedOut();
  useCheckoutPayment.getState().reset();
  await showQr(60000);
  await endProcess();
  await endProcess();
  expect(usePickerResume.getState().checkoutOffer).toBeNull();
  expect(await pickedAt(61100)).toBe(60000);
});

it.each([
  ["the order is placed", () => useCart.getState().clear()],
  ["the client signs out", () => useCart.getState().reset()],
  ["another basket takes its place", () => useCart.setState({ cartId: "cart_2", cart: null })],
])("the amount goes when %s", async (_name, end) => {
  await restartAfterQr(null);
  await showQr(60000);
  end();
  await endProcess();
  useCart.setState({ cartId: "cart_1", cart: { id: "cart_1", state: "draft", version: 4, lines: [] } as never });
  expect(await pickedAt(61100)).toBe(61100);
});
