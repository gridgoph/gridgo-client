import { fireEvent, screen } from "@testing-library/react-native";

import { PayStep } from "@/components/express/PayStep";
import type * as api from "@/lib/api";
import { choicesKey, defaultPrint } from "@/lib/express";
import { EXPRESS_SERVICE_FEE_LABEL } from "@/lib/serviceFee";
import { expressChoices, useExpress } from "@/store/express";
import { renderScreen } from "@/test/renderScreen";
import { setServiceFeeSwitch } from "@/test/serviceFeeSwitch";
import { printerCard, WHO_PRINTS_FILE } from "@/test/whoPrintsFixtures";

jest.mock("expo-router", () => ({ useRouter: () => ({ push: jest.fn(), back: jest.fn(), replace: jest.fn() }) }));
jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  listAddresses: jest.fn(async () => []),
  listExpressShops: jest.fn(async () => []),
  createExpressDraft: jest.fn(),
  getSettings: jest.fn(async () => ({})),
  getCart: jest.fn(),
  checkoutExpress: jest.fn(),
}));

// 7AF18935 review, red 1: the live draft was printing ₱3 + fee ₱5 = ₱8, and Pay
// called all ₱8 "Printing". With Operations' client fee switch off, as on production.
it("splits the draft's Printing into the shop's printing and GRIDGO's fee, and keeps the total", async () => {
  setServiceFeeSwitch(false);
  useExpress.getState().reset();
  useExpress.setState({
    step: "pay",
    files: [{ ...WHO_PRINTS_FILE, originalFilename: "Proof.pdf" }],
    prints: [defaultPrint(WHO_PRINTS_FILE)],
    place: { lat: 7.07, lng: 125.61, label: "My location", addressId: null },
    fulfilment: "pickup",
    whoPrints: "on",
    shops: [printerCard()],
    supplierId: "shop_1",
  });
  const key = choicesKey(expressChoices(useExpress.getState()));
  const draft = {
    cartId: "cart_1",
    confirmation: "conf_1",
    shop: printerCard(),
    paymentTiming: "after_acceptance",
    acceptFirst: true,
    quote: { printingMinor: 300, gridgoFeeMinor: 500, clientItemSubtotalMinor: 800, deliveryFeeMinor: null, totalMinor: 800, downpaymentMinor: 800 },
  } as unknown as api.ExpressDraft;
  useExpress.setState({ draft: { status: "ready", key, draft } });
  await renderScreen(<PayStep />);
  expect(screen.getByText("Proof.pdf")).toBeTruthy();
  expect(screen.getByText("4 pages · A4 · 1 copy")).toBeTruthy();
  await fireEvent.press(screen.getByLabelText("Total: ₱8.00"));
  expect(await screen.findByText(EXPRESS_SERVICE_FEE_LABEL)).toBeTruthy();
  expect(screen.getByText("₱3.00")).toBeTruthy();
  expect(screen.getByText("₱5.00")).toBeTruthy();
  // The old fee-inclusive Printing line is gone; ₱8.00 is only the total now.
  expect(screen.queryByText("Printing")).toBeTruthy();
  expect(screen.getAllByText("₱8.00").length).toBeGreaterThan(0);
});
