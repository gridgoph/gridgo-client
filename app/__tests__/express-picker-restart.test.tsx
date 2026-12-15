import AsyncStorage from "@react-native-async-storage/async-storage";
import { fireEvent, screen, waitFor } from "@testing-library/react-native";

import { AcceptFirstScreen } from "@/components/express/AcceptFirstScreen";
import { FilesStep } from "@/components/express/FilesStep";
import * as api from "@/lib/api";
import { EXPRESS_MAX_FILES } from "@/lib/express";
import { filesDraft, PICKER_RESUME_MAX_MS } from "@/lib/pickerResume";
import { resetServerClock } from "@/lib/serverClock";
import { useExpress } from "@/store/express";
import { useAcceptFirstPayment } from "@/store/expressReceipt";
import { usePickerResume } from "@/store/pickerResume";
import { useSession } from "@/store/session";
import { acceptedOrder, FIXED_NOW, QR_OPTION, seedRequest } from "@/test/acceptFirstFixtures";
import { REPORT_FILE } from "@/test/expressPreviewFixtures";
import { RESUME_KEY, ResumeSlot } from "@/test/pickerResumeHarness";
import { renderScreen } from "@/test/renderScreen";

const mockPush = jest.fn();
const mockPick = jest.fn();
const mockTake = jest.fn();
const mockUpload = jest.fn();
const mockClear = jest.fn();
const mockDiscard = jest.fn();
jest.mock("expo-router", () => ({
  Stack: { Screen: () => null },
  useRouter: () => ({ push: mockPush }),
}));
jest.mock("@/hooks/useLiveRefresh", () => ({ useLiveRefresh: () => undefined }));
jest.mock("@/lib/expressPicker", () => ({
  ...jest.requireActual("@/lib/expressPicker"),
  clearPendingPicks: () => mockClear(),
  discardPickerCopy: (uri: string) => mockDiscard(uri),
  androidPicker: () => ({ pick: mockPick, takeResult: mockTake }),
}));
jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  getOrder: jest.fn(),
  payExpress: jest.fn(),
  uploadFile: (...args: unknown[]) => mockUpload(...args),
}));
jest.mock("@/lib/receiptOcrRecognize", () => ({ recognizeReceiptFromUri: async () => ({ text: "", confidence: 0 }) }));
jest.mock("expo-crypto", () => ({ randomUUID: () => "sample-retry-key" }));

const file = { uri: "file:///cache/new.png", name: "new.png", mimeType: "image/png", size: 4096 };
const order = acceptedOrder([QR_OPTION]);
const receipt = { kind: "express_receipt", orderId: order.id, payBy: order.expressOrder!.payBy, reference: "1234567890" } as const;

beforeEach(async () => {
  await AsyncStorage.clear();
  resetServerClock(0, true);
  seedRequest();
  useSession.setState({ user: { id: "u1" } as never });
  useExpress.getState().reset();
  jest.mocked(api.getOrder).mockResolvedValue(order);
  mockPush.mockClear();
  mockClear.mockClear();
  mockDiscard.mockClear();
  mockPick.mockReset().mockImplementation(() => new Promise(() => undefined));
  mockTake.mockReset();
  mockUpload.mockReset().mockImplementation((asset) => ({
    cancel: jest.fn(),
    done: Promise.resolve({ ...REPORT_FILE, fileId: asset.name, originalFilename: asset.name }),
  }));
});

// No JS callback survives. Only the persisted record and the selection
// Android delivers to the recreated activity are available on the new run.
function restart(userId = "u1", assets = [file]) {
  const id = usePickerResume.getState().attempt!.id;
  useSession.setState({ user: null });
  usePickerResume.setState(usePickerResume.getInitialState());
  useSession.setState({ user: { id: userId } as never });
  mockTake.mockImplementationOnce(async (attempt) => attempt === id ? { canceled: false, assets } : null);
}

it("opens the same QR form, restores the typed reference, and attaches once without submitting", async () => {
  await usePickerResume.getState().begin(receipt);
  restart();
  const home = await renderScreen(<ResumeSlot />);
  await waitFor(() => expect(mockPush).toHaveBeenCalledWith({
    pathname: "/express/order/[id]", params: { id: order.id, receipt: "1" },
  }));
  await home.unmount();
  expect(usePickerResume.getState().takeReceipt("another")).toBeNull();
  await renderScreen(<AcceptFirstScreen order={order} openReceipt previous={null} now={FIXED_NOW} onResult={jest.fn()} onShowOrder={jest.fn()} />);
  expect(await screen.findByText("Receipt added")).toBeTruthy();
  expect(useAcceptFirstPayment.getState().reference).toBe(receipt.reference);
  expect(mockUpload).toHaveBeenCalledTimes(1);
  expect(api.payExpress).not.toHaveBeenCalled();
  expect(mockDiscard).toHaveBeenCalledWith(file.uri);
  expect(mockUpload.mock.calls[0].slice(0, 2)).toEqual([expect.objectContaining(file), "payment_proof"]);
  expect(usePickerResume.getState().takeReceipt(order.id)).toBeNull();
  expect(await AsyncStorage.getItem(RESUME_KEY)).toBeNull();
});

it.each(["account", "expired", "logout", "cancel"] as const)("does not reopen Files after %s", async (reason) => {
  await usePickerResume.getState().begin({ kind: "express_files", draft: filesDraft(useExpress.getState()) });
  restart(reason === "account" ? "u2" : "u1");
  if (reason === "expired") {
    const record = JSON.parse((await AsyncStorage.getItem(RESUME_KEY))!);
    await AsyncStorage.setItem(RESUME_KEY, JSON.stringify({ ...record, at: Date.now() - PICKER_RESUME_MAX_MS - 1 }));
  }
  mockClear.mockClear();
  if (reason === "logout") usePickerResume.getState().signedOut();
  if (reason === "logout") usePickerResume.getState().setOwner("u1");
  if (reason === "cancel") mockTake.mockReset().mockResolvedValue({ canceled: true });
  await usePickerResume.getState().load();
  expect(usePickerResume.getState().openRecovered()).toBeNull();
  expect(mockUpload).not.toHaveBeenCalled();
  expect(mockClear).toHaveBeenCalled();
  expect(await AsyncStorage.getItem(RESUME_KEY)).toBeNull();
});

it("discards a returned screenshot when the server has closed the payment window", async () => {
  await usePickerResume.getState().begin(receipt);
  restart();
  jest.mocked(api.getOrder).mockResolvedValue(acceptedOrder([QR_OPTION], { payBy: new Date(0).toISOString() }));
  await usePickerResume.getState().load();
  expect(usePickerResume.getState().openRecovered()).toBeNull();
  expect(usePickerResume.getState().takeReceipt(order.id)).toBeNull();
  expect(await AsyncStorage.getItem(RESUME_KEY)).toBeNull();
});

it("will not hand a receipt to the form if time ran out after navigating", async () => {
  await usePickerResume.getState().begin(receipt);
  restart();
  await usePickerResume.getState().load();
  expect(usePickerResume.getState().openRecovered()).toMatchObject(receipt);
  resetServerClock(300_000, true);
  expect(usePickerResume.getState().takeReceipt(order.id)).toBeNull();
  expect(mockDiscard).toHaveBeenCalledWith(file.uri);
});

it("restores Files with the previous print settings and every new selection after the phone kills the picker caller", async () => {
  useExpress.getState().presetPlan("whiteprint");
  useExpress.getState().addFile(REPORT_FILE);
  const prints = useExpress.getState().prints.map(print => ({ ...print, copies: 3 }));
  useExpress.setState({ prints });
  mockUpload.mockReturnValueOnce({ cancel: jest.fn(), done: new Promise(() => undefined) });
  useExpress.getState().upload({ ...file, name: "pending.png", uri: "file:///data/user/0/example/cache/gridgo-picker/pick123.tmp" });
  const original = await renderScreen(<FilesStep />);
  await fireEvent.press(screen.getByRole("button", { name: "This phone" }));
  await waitFor(() => expect(mockPick).toHaveBeenCalledTimes(1));
  expect(mockPick.mock.calls[0][2]).toBe(EXPRESS_MAX_FILES - 2);
  const saved = JSON.parse((await AsyncStorage.getItem(RESUME_KEY))!);
  expect(saved).toMatchObject({ kind: "express_files", draft: { prints }, attemptId: mockPick.mock.calls[0][0] });
  await original.unmount();
  restart("u1", [file, { ...file, name: "second.png", uri: "file:///cache/second.png" }]);
  expect(useExpress.getState().files).toHaveLength(0);
  await renderScreen(<ResumeSlot />);
  await waitFor(() => expect(useExpress.getState().files).toHaveLength(4));
  expect(useExpress.getState().prints[0].copies).toBe(3);
  expect(useExpress.getState().step).toBe("files");
  expect(mockPush).toHaveBeenCalledWith({ pathname: "/express", params: { plan: "whiteprint" } });
  await usePickerResume.getState().load();
  expect(mockPush).toHaveBeenCalledTimes(1);
  expect(mockUpload).toHaveBeenCalledTimes(4);
  expect(mockDiscard).toHaveBeenCalledWith(file.uri);
  expect(mockUpload.mock.calls[1][0].name).toBe("pending.png");
  expect(mockUpload.mock.calls[1][3].idempotencyKey).toBe(saved.pending[0].idempotencyKey);
  expect(await AsyncStorage.getItem(RESUME_KEY)).toBeNull();
});

it("keeps the receipt target through a failed order read and hands off once a retry succeeds", async () => {
  await usePickerResume.getState().begin(receipt);
  restart();
  jest.mocked(api.getOrder).mockRejectedValueOnce(new Error("offline"));
  await usePickerResume.getState().load();
  expect(usePickerResume.getState().openRecovered()).toBeNull();
  expect(await AsyncStorage.getItem(RESUME_KEY)).not.toBeNull();
  await usePickerResume.getState().load();
  expect(usePickerResume.getState().openRecovered()).toMatchObject({ ...receipt, assets: [file] });
  expect(mockTake).toHaveBeenCalledTimes(1);
  expect(await AsyncStorage.getItem(RESUME_KEY)).toBeNull();
});

it("keeps the Home fallback on a second restart after an offline order read", async () => {
  await usePickerResume.getState().begin(receipt);
  restart();
  jest.mocked(api.getOrder).mockRejectedValueOnce(new Error("offline"));
  await usePickerResume.getState().load();
  usePickerResume.setState({ ...usePickerResume.getInitialState(), owner: "u1" });
  mockTake.mockResolvedValue(null);
  await usePickerResume.getState().load();
  expect(usePickerResume.getState().openRecovered()).toBeNull();
  expect(await usePickerResume.getState().claim()).toMatchObject(receipt);
});

it("removes a closed receipt from disk even without a returned selection", async () => {
  await usePickerResume.getState().begin({ ...receipt, payBy: new Date(0).toISOString() });
  restart();
  mockTake.mockReset().mockResolvedValue(null);
  jest.mocked(api.getOrder).mockClear();
  await usePickerResume.getState().load();
  expect(await AsyncStorage.getItem(RESUME_KEY)).toBeNull();
  expect(api.getOrder).not.toHaveBeenCalled();
});

it("clears the native picker on a direct account swap", () => {
  usePickerResume.getState().setOwner("different");
  expect(mockClear).toHaveBeenCalledTimes(1);
});

it("does not start a real pick or persist a draft from the walkthrough", async () => {
  useExpress.setState({ sample: true });
  await renderScreen(<FilesStep />);
  await fireEvent.press(screen.getByRole("button", { name: "This phone" }));
  expect(mockPick).not.toHaveBeenCalled();
  expect(await AsyncStorage.getItem(RESUME_KEY)).toBeNull();
});
