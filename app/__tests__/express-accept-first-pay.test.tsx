import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";

import { AcceptFirstScreen, useAcceptFirstPayment } from "@/components/express/AcceptFirstScreen";
import * as api from "@/lib/api";
import { usePlatformSettings } from "@/store/platformSettings";
import { useExpressShops } from "@/store/expressShops";
import { acceptedOrder, FIXED_NOW, QR_OPTION, seedRequest, SHOP_A, SHOP_B } from "@/test/acceptFirstFixtures";
import { renderScreen } from "@/test/renderScreen";
import { feeSettings, setServiceFeeSwitch } from "@/test/serviceFeeSwitch";

jest.mock("expo-router", () => ({
  Stack: { Screen: () => null },
  useRouter: () => ({ push: jest.fn(), replace: jest.fn() }),
}));
jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  payExpress: jest.fn(),
}));

// DCF1099B items 5–8. One press per file: it goes last.

const CASH: api.ExpressPayOption = { method: "cash_at_pickup", available: true, reason: null };
const HOME_NO_CASH: api.ExpressPayOption = { method: "cash_at_pickup", available: false, reason: "home_printer_qr_only" };

const screenFor = (order: api.Order) => (
  <AcceptFirstScreen order={order} previous={null} now={FIXED_NOW} onResult={jest.fn()} onShowOrder={jest.fn()} />
);

beforeEach(() => {
  seedRequest();
  setServiceFeeSwitch(true);
});

it("with no cash on offer, opens on QR Ph: GRIDGO's QR, the amount, Save QR and the receipt", async () => {
  await renderScreen(screenFor(acceptedOrder([{ ...CASH, available: false, reason: "cash_disabled" }, QR_OPTION])));
  expect(screen.getByText(`${SHOP_A.name} accepted`)).toBeTruthy();
  expect(screen.getByText("Pay GRIDGO")).toBeTruthy();
  // The QR's amount and the breakdown's total (7AF18935 review, red 3).
  expect(screen.getAllByText("₱43.50")).toHaveLength(2);
  expect(screen.getByRole("button", { name: /Save/ })).toBeTruthy();
  expect(screen.getByText("Add your receipt")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Send receipt" }).props.accessibilityState).toMatchObject({ disabled: true });
  expect(screen.getByText("Under ₱300, the shop starts printing as soon as you send it.")).toBeTruthy();
  // Cash is not offered, so there is no switch to it.
  expect(screen.queryByRole("tab", { name: "Cash at pickup" })).toBeNull();
});

// 7AF18935 review, red 3: cash showed ₱54 + ₱11 = ₱65, and the same order on QR Ph showed only "Pay GRIDGO ₱65".
it("with the client fee switch off, QR Ph keeps the breakdown cash shows, for the amount the QR asks", async () => {
  setServiceFeeSwitch(false);
  await renderScreen(screenFor(acceptedOrder([{ ...CASH, available: false, reason: "cash_disabled" }, QR_OPTION])));
  expect(screen.getByText("Pay GRIDGO")).toBeTruthy();
  expect(screen.getByText("Printing · 12 pages × ₱3 · shop price")).toBeTruthy();
  expect(screen.getByText("GRIDGO service fee")).toBeTruthy();
  expect(screen.getByText("Total")).toBeTruthy();
});

it("on QR Ph, a breakdown that is not the QR's amount is not drawn", async () => {
  const order = acceptedOrder([{ ...CASH, available: false, reason: "cash_disabled" }, QR_OPTION]);
  const express = order.expressOrder as api.ExpressOrder;
  const stale = { ...order, expressOrder: { ...express, money: { ...(express.money as api.ExpressMoney), totalMinor: 9900 } } };
  await renderScreen(screenFor(stale));
  expect(screen.getByText("Pay GRIDGO")).toBeTruthy();
  expect(screen.queryByText("GRIDGO service fee")).toBeNull();
  expect(screen.queryByText("Total")).toBeNull();
});

it("a home printer takes QR only, with cash crossed out", async () => {
  const order = acceptedOrder([HOME_NO_CASH, QR_OPTION], {
    money: { printingMinor: 6000, extrasMinor: 0, gridgoFeeMinor: 1200, feeRule: { minimumMinor: 500, rateBasisPoints: 2000, applied: "rate", roundTotalUpToMinor: 50 }, deliveryFeeMinor: 3900, discountMinor: 0, totalMinor: 11100, printedPages: 30 },
  }, { fulfillmentMode: "delivery", totalMinor: 11100, dropoff: { lat: 7.06, lng: 125.6, label: "Campus Gate 2" } } as Partial<api.Order>);
  markHomePrinter();
  await renderScreen(screenFor(order));
  expect(screen.getByText("Home printer accepted")).toBeTruthy();
  expect(screen.getByText("Printing · 30 pages × ₱2")).toBeTruthy();
  expect(screen.getByText("Delivery · rider")).toBeTruthy();
  expect(screen.getByLabelText("Cash. Not for home printers")).toBeTruthy();
  expect(screen.getByText("Campus Gate 2 · show your PIN")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Pay ₱111 with QR Ph" })).toBeTruthy();
});

it("a home printer's pickup point is unlocked for this client alone once it accepts", async () => {
  const order = acceptedOrder([HOME_NO_CASH, QR_OPTION], {
    money: { printingMinor: 2400, extrasMinor: 0, gridgoFeeMinor: 500, feeRule: { minimumMinor: 500, rateBasisPoints: 2000, applied: "minimum", roundTotalUpToMinor: 50 }, deliveryFeeMinor: null, discountMinor: 0, totalMinor: 2900, printedPages: 12 },
    pickupPoint: { kind: "guardhouse", description: "Green gate by the chapel", lat: 7.06, lng: 125.6, barangay: "Sample Village", distanceMeters: 450, walkingTimeMinutes: 6, onlyVisibleToYou: true },
  }, { totalMinor: 2900 });
  await renderScreen(screenFor(order));
  expect(screen.getByText("Pickup point unlocked")).toBeTruthy();
  expect(screen.getByText("Only you can see this · hides after pickup")).toBeTruthy();
  expect(screen.getByText("Guardhouse · Green gate by the chapel")).toBeTruthy();
  expect(screen.getByText(/^450 m · 6 min walk/)).toBeTruthy();
  expect(screen.getByRole("button", { name: "Directions" })).toBeTruthy();
  expect(screen.getByText(/12 pages ₱24 \+ GRIDGO service fee ₱5/)).toBeTruthy();
  expect(screen.getByRole("button", { name: "Pay ₱29 with QR Ph" })).toBeTruthy();
});

// 7AF18935 review, amber 4: "₱54 + ₱11" beside ₱57.50 after a voucher did not add up.
it("the unlocked pickup summary names the discount that makes it add up to the amount", async () => {
  const order = acceptedOrder([HOME_NO_CASH, QR_OPTION], {
    money: { printingMinor: 2400, extrasMinor: 0, gridgoFeeMinor: 500, feeRule: null, deliveryFeeMinor: null, discountMinor: 400, totalMinor: 2500, printedPages: 12 },
    pickupPoint: { kind: "guardhouse", description: "Green gate by the chapel", lat: 7.06, lng: 125.6, barangay: "Sample Village", distanceMeters: 450, walkingTimeMinutes: 6, onlyVisibleToYou: true },
  }, { totalMinor: 2500 });
  await renderScreen(screenFor(order));
  expect(screen.getByText(/12 pages ₱24 \+ GRIDGO service fee ₱5 − discount ₱4/)).toBeTruthy();
  expect(screen.getByRole("button", { name: "Pay ₱25 with QR Ph" })).toBeTruthy();
});

it("a zero-fee unlocked pickup still names its discount, and no fee", async () => {
  // 7AF18935 second review, amber 3: ₱24 − ₱4 = ₱20 read only "12 pages".
  const order = acceptedOrder([HOME_NO_CASH, QR_OPTION], {
    money: { printingMinor: 2400, extrasMinor: 0, gridgoFeeMinor: 0, feeRule: null, deliveryFeeMinor: null, discountMinor: 400, totalMinor: 2000, printedPages: 12 },
    pickupPoint: { kind: "guardhouse", description: "Green gate by the chapel", lat: 7.06, lng: 125.6, barangay: "Sample Village", distanceMeters: 450, walkingTimeMinutes: 6, onlyVisibleToYou: true },
  }, { totalMinor: 2000 });
  await renderScreen(screenFor(order));
  expect(screen.getByText(/12 pages ₱24 − discount ₱4/)).toBeTruthy();
  expect(screen.queryByText(/GRIDGO service fee/)).toBeNull();
});

it("cash at pickup is the default when offered: the breakdown, then one Confirm", async () => {
  jest.mocked(api.payExpress).mockResolvedValue({ orderId: "order_1", state: "payment_authorized", expressOrder: acceptedOrder([CASH, QR_OPTION]).expressOrder as api.ExpressOrder });
  await renderScreen(screenFor(acceptedOrder([CASH, QR_OPTION])));
  expect(screen.getByText(`${SHOP_A.name} accepted`)).toBeTruthy();
  expect(screen.getByText("Printing · 12 pages × ₱3 · shop price")).toBeTruthy();
  expect(screen.getByText("GRIDGO service fee")).toBeTruthy();
  expect(screen.queryByText(/GRIDGO service fee ·/)).toBeNull();
  expect(screen.getByText("₱43.50")).toBeTruthy();
  expect(screen.getByRole("radio", { name: "Cash at pickup" }).props.accessibilityState).toMatchObject({ selected: true });
  expect(screen.getByRole("radio", { name: "QR Ph" })).toBeTruthy();
  expect(screen.getByText(/^Confirm within/)).toBeTruthy();
  fireEvent.press(screen.getByRole("button", { name: "Confirm · pay ₱43.50 at pickup" }));
  await waitFor(() => expect(api.payExpress).toHaveBeenCalledWith("order_1", { method: "cash_at_pickup", expectedAmountMinor: 4350 }));
});

/** The waiting shop as a home printer, as `POST /express/shops` lists one. */
function markHomePrinter() {
  useExpressShops.getState().remember([{ ...SHOP_A, printerType: "home", barangay: "Sample Village", location: null }]);
}

it.each(["unpaid resend", "reroute"])("takes sample proof on the accepted review %s successor", async (path) => {
  usePlatformSettings.getState().adopt({
    ...feeSettings(false),
    paymentQr: { imageUrl: "https://example.test/platform-qr.png" },
  } as api.PlatformSettings);
  const order = acceptedOrder([CASH, QR_OPTION], {
    request: { requestId: "order_1", previousOrderId: "order_1", nextOrderId: null, attempt: 2, shopsPerRound: 3, shopInRound: 2 },
    currentSupplierId: path === "reroute" ? "shop_b" : "shop_a",
    fileReplacement: { changesLeft: 1, pending: null, latest: null, locked: false },
  }, {
    id: "successor",
    supplierId: path === "reroute" ? "shop_b" : "shop_a",
    payments: { initial: { status: "not_submitted", simulated: true } as api.PaymentInstallment },
  });
  if (path === "reroute") {
    useExpressShops.getState().remember([{ ...SHOP_B, printerType: "home", location: null }]);
  }
  jest.mocked(api.payExpress).mockResolvedValue({ orderId: order.id, state: "payment_authorized", expressOrder: order.expressOrder! });
  await renderScreen(screenFor(order));
  if (path === "reroute") await fireEvent.press(screen.getByRole("button", { name: "Continue to sample proof" }));
  expect(screen.getByText("Add sample receipt")).toBeTruthy();
  expect(screen.queryByLabelText("GRIDGO payment QR")).toBeNull();
  expect(screen.queryByRole("button", { name: /Save/ })).toBeNull();
  expect(screen.queryByText("Pay GRIDGO")).toBeNull();
  await act(async () => {
    useAcceptFirstPayment.getState().setProof({ phase: "stored", fileId: "sample", fileName: "sample.png", localUri: null, error: null, progress: 1 });
  });
  await fireEvent.changeText(screen.getByLabelText("Sample reference"), "SAMPLE-1234");
  await fireEvent.press(screen.getByRole("button", { name: "Send sample receipt" }));
  expect(api.payExpress).toHaveBeenCalledWith("successor", { method: "qr_ph", reference: "SAMPLE-1234", proofFileId: "sample", expectedAmountMinor: 4350 });
});

it.each([true, false])("shows the closed review hours on a successor with no payable method (simulated %s)", async (simulated) => {
  const order = acceptedOrder([
    { method: "cash_at_pickup", available: false, reason: simulated ? "review_data_money_forbidden" : "cash_disabled" },
    { ...QR_OPTION, available: false, reason: "manual_review_closed" },
  ], {
    request: { requestId: "order_1", previousOrderId: "order_1", nextOrderId: null, attempt: 2, shopInRound: 2, shopsPerRound: 3 },
  }, {
    id: "large-successor", totalMinor: 36000,
    payments: { initial: { status: "not_submitted", simulated } as api.PaymentInstallment },
  });
  await renderScreen(screenFor(order));
  expect(screen.getByText("Payment unavailable")).toBeTruthy();
  expect(screen.getByText("Receipt review is closed. Review hours are 8 AM – 5 PM (Davao time).")).toBeTruthy();
  expect(screen.queryByLabelText("GRIDGO payment QR")).toBeNull();
  expect(screen.queryByRole("button", { name: /Add|Send.*receipt|Save|Pay.*QR/i })).toBeNull();
});
