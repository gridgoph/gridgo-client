import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";

import ExpressOrderRoute from "@/app/express/order/[id]";
import { resetNoDealMaps } from "@/components/express/PriceDiscussion";
import * as api from "@/lib/api";
import { useExpress } from "@/store/express";
import { usePlatformSettings } from "@/store/platformSettings";
import { acceptedOrder, payStartAsOlderGridgo, QR_OPTION } from "@/test/acceptFirstFixtures";
import { REPORT_FILE } from "@/test/expressPreviewFixtures";
import { choiceOrder, mapOrder } from "@/test/priceDiscussionFixtures";
import { renderScreen } from "@/test/renderScreen";

const mockRouter = { push: jest.fn(), replace: jest.fn(), dismissTo: jest.fn(), canGoBack: () => true };
let mockReadOrder: () => Promise<void>;
let mockReadSettings: () => Promise<void>;
jest.mock("expo-router", () => {
  const { useEffect } = jest.requireActual("react");
  return {
    Stack: { Screen: () => null },
    useLocalSearchParams: () => ({ id: "order_1" }),
    useRouter: () => mockRouter,
    useFocusEffect: (effect: () => void) => useEffect(effect, [effect]),
  };
});
jest.mock("@/hooks/useLiveRefresh", () => ({
  useLiveRefresh: (resources: string[], read: () => Promise<void>) => {
    if (resources.includes("orders")) mockReadOrder = read;
    if (resources.includes("settings")) mockReadSettings = read;
  },
}));
jest.mock("@/lib/nativeModules", () => ({
  ...jest.requireActual("@/lib/nativeModules"),
  getDocumentPickerNative: () => ({ getDocumentAsync: async () => ({ assets: [{ uri: "file:///new.pdf", name: "new.pdf" }] }) }),
}));
jest.mock("@/lib/upload/send", () => ({
  ...jest.requireActual("@/lib/upload/send"),
  startUpload: () => ({ done: Promise.resolve(jest.requireActual("@/test/expressPreviewFixtures").REPORT_FILE), cancel: jest.fn() }),
}));
jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  getOrder: jest.fn(),
  getSettings: jest.fn(),
  listOrderRefunds: jest.fn(async () => []),
  prepareExpressPreview: jest.fn(),
  quoteExpressReplacement: jest.fn(),
  sendExpressReplacement: jest.fn(),
}));

const enabled = { expressFileReplacementEnabled: true, expressPriceLoweringEnabled: false } as api.PlatformSettings;
const record = { locked: false, pending: null, changesLeft: 1, latest: { id: "replace", shopAnswer: "no_shop_price" } };
const unpaid = () => acceptedOrder([QR_OPTION], {
  printSettings: [{ fileId: "old", copies: 1, paper: "a4", colour: "bw", layout: "fit_to_paper", sides: "one", acceptedWarnings: [], pages: null, note: "" }],
}, {
  productionItems: [{ id: "line", itemName: "Document" } as api.ProductionItem],
  payments: { initial: { status: "not_submitted" } as api.PaymentInstallment },
});

beforeEach(() => {
  payStartAsOlderGridgo();
  resetNoDealMaps();
  mockRouter.push.mockClear();
  jest.mocked(api.getSettings).mockResolvedValue(enabled);
  jest.mocked(api.prepareExpressPreview).mockResolvedValue([{ fileId: REPORT_FILE.fileId, analysisKey: "prepared", status: "ready" }]);
});

// Confirmation review of #558, item 3: the shop accepts while the client has the order screen in front.
// Nothing starts paying until the client taps to show the QR, so Replace file stays offered. Render-only.
it("an acceptance on screen shows the amount and one button, starts nothing, and keeps Replace file", async () => {
  jest.mocked(api.getSettings).mockResolvedValue({ ...enabled, expressPriceLoweringEnabled: true });
  usePlatformSettings.getState().adopt({ ...enabled, expressPriceLoweringEnabled: true });
  jest.mocked(api.getOrder).mockResolvedValue(unpaid());
  await renderScreen(<ExpressOrderRoute />);
  expect(await screen.findByRole("button", { name: "Show QR to pay ₱43.50" })).toBeTruthy();
  expect(await screen.findByText("Replace file")).toBeTruthy();
  expect(api.startExpressPayment).not.toHaveBeenCalled();
  expect(screen.queryByText("Pay GRIDGO")).toBeNull();
});

async function previewNewFile() {
  await fireEvent.press(await screen.findByRole("button", { name: "Replace file" }));
  await fireEvent.press(screen.getByRole("button", { name: "Choose new file" }));
  await fireEvent.press(await screen.findByRole("button", { name: "Preview file and price" }));
}

it.each(["preview", "send"])("closes replacement when %s returns disabled and the subsequent settings read fails", async (step) => {
  usePlatformSettings.getState().adopt(enabled);
  jest.mocked(api.getOrder).mockResolvedValue(unpaid());
  let finishRead!: (value: api.PlatformSettings) => void;
  jest.mocked(api.getSettings).mockReturnValueOnce(new Promise(resolve => { finishRead = resolve; }));
  const disabled = new api.ApiError(404, { error: "express_file_replacement_disabled" });
  if (step === "preview") jest.mocked(api.quoteExpressReplacement).mockRejectedValueOnce(disabled);
  else {
    jest.mocked(api.quoteExpressReplacement).mockResolvedValueOnce({ mode: "resend", quoteStatus: "priced", canSend: true, oldUnitCount: 1, newUnitCount: 12 });
    jest.mocked(api.sendExpressReplacement).mockRejectedValueOnce(disabled);
  }
  await renderScreen(<ExpressOrderRoute />);
  expect(await screen.findByText("Pay GRIDGO")).toBeTruthy();
  expect(screen.queryByText("Replace file")).toBeNull();
  await act(async () => finishRead(enabled));
  jest.mocked(api.getSettings).mockRejectedValue(new Error("offline"));
  await previewNewFile();
  if (step === "send") await fireEvent.press(await screen.findByRole("button", { name: "Send replacement to shop" }));
  await waitFor(() => expect(screen.queryByText("Replace file")).toBeNull());
  await act(async () => mockReadSettings());
  expect(screen.queryByText("Choose new file")).toBeNull();
  expect(screen.queryByText("Replace file")).toBeNull();
});

it.each(["documents", "plans"])("opens the %s reroute on the same mounted screen after a mandatory refund settles", async (family) => {
  const initial = acceptedOrder([QR_OPTION]);
  const receipt = { ...initial.expressOrder!.payment!, status: "pending_confirmation", release: { method: "qr_ph", kind: "receipt_under_limit", at: "" } };
  jest.mocked(api.getOrder).mockResolvedValue({ ...initial, state: "payment_authorized", expressOrder: { ...initial.expressOrder!, payment: receipt } });
  const pick = jest.fn().mockResolvedValue(null);
  useExpress.setState({ startRequestPick: pick });
  await renderScreen(<ExpressOrderRoute />);
  await fireEvent.press(await screen.findByRole("button", { name: "View order" }));
  const settled = family === "plans" ? mapOrder() : choiceOrder();
  const refund = { id: "refund", status: "owed", amountMinor: 4350 };
  const declined = { ...record, latest: { id: "replace", shopAnswer: "declined" } };
  jest.mocked(api.getOrder).mockResolvedValue({ ...settled, state: "cancelled", expressOrder: {
    ...settled.expressOrder!, reroute: null, fileReplacement: { ...declined, refund },
  } });
  await act(async () => mockReadOrder());
  expect(screen.getByText("Refund owed · ₱43.50")).toBeTruthy();
  jest.mocked(api.getOrder).mockResolvedValue({ ...settled, state: "cancelled", expressOrder: {
    ...settled.expressOrder!, fileReplacement: { ...declined, refund: { ...refund, status: "paid" } },
  } });
  await act(async () => mockReadOrder());
  if (family === "documents") expect(await screen.findByText("Find a shop myself")).toBeTruthy();
  else await waitFor(() => expect(mockRouter.push).toHaveBeenCalledWith("/express"));
});

it.each(["plans", "documents"])("leaves initial Pay for the projected %s reroute after confirming a no-price replacement", async (family) => {
  const initial = unpaid();
  initial.expressOrder!.product = (family === "plans" ? mapOrder() : choiceOrder()).expressOrder!.product;
  jest.mocked(api.getOrder).mockResolvedValue(initial);
  const pick = jest.fn().mockResolvedValue(null);
  useExpress.setState({ startRequestPick: pick });
  jest.mocked(api.quoteExpressReplacement).mockResolvedValue({ mode: "resend", quoteStatus: "no_shop_price", newUnitCount: 12, oldUnitCount: 1, canSend: false });
  await renderScreen(<ExpressOrderRoute />);
  expect(await screen.findByText("Pay GRIDGO")).toBeTruthy();
  await previewNewFile();
  const next = family === "plans" ? mapOrder() : choiceOrder();
  next.expressOrder!.fileReplacement = record;
  // An older projection can still carry the original pay window on the response.
  jest.mocked(api.sendExpressReplacement).mockResolvedValue({ orderId: initial.id, state: initial.state, expressOrder: {
    ...next.expressOrder!, payment: initial.expressOrder!.payment, payBy: initial.expressOrder!.payBy,
  } });
  jest.mocked(api.getOrder).mockResolvedValue(next);
  await fireEvent.press(await screen.findByRole("button", { name: "Find another printer" }));
  expect(api.sendExpressReplacement).toHaveBeenCalledWith(initial.id, expect.objectContaining({
    confirmNoShopPrice: true, file: expect.objectContaining({ fileId: REPORT_FILE.fileId }),
  }), expect.any(String));
  if (family === "plans") await waitFor(() => expect(pick).toHaveBeenCalled());
  else expect(await screen.findByText("Find a shop myself")).toBeTruthy();
  expect(screen.queryByText("Pay GRIDGO")).toBeNull();
});
