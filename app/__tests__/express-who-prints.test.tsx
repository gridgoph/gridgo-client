import { screen } from "@testing-library/react-native";

import { PrinterStep } from "@/components/express/PrinterStep";
import { checkBigOrder, type ExpressShop, type PlatformSettings } from "@/lib/api";
import { usePlatformSettings } from "@/store/platformSettings";
import { defaultPrint } from "@/lib/express";
import { renderScreen } from "@/test/renderScreen";
import { printerCard, printersRead, seedWhoPrints, WHO_PRINTS_FILE } from "@/test/whoPrintsFixtures";

jest.mock("expo-router", () => ({ useRouter: () => ({ push: jest.fn(), back: jest.fn() }) }));
jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  listAddresses: jest.fn(async () => []),
  readExpressPrinters: jest.fn(),
  createExpressDraft: jest.fn(),
  checkBigOrder: jest.fn(),
}));

// gridgo-client#478 (1A336F51): the full-screen "Who prints it?" map. No presses in this file.

const priced = (totalMinor: number, overrides: Partial<ExpressShop> = {}) =>
  printerCard({
    price: { totalMinor, printedPages: 12, perPageMinor: 300, perPageMixed: false },
    quote: { clientItemSubtotalMinor: totalMinor } as ExpressShop["quote"],
    ...overrides,
  });

it("is one map with chips and a bottom bar: no Just print it, no list, no red error", async () => {
  const read = printersRead([priced(4350), priced(2900, { supplierId: "shop_2", name: "Second Print" })]);
  seedWhoPrints({ fulfilment: "pickup", printers: read, shops: read.shops });
  await renderScreen(<PrinterStep />);
  for (const label of ["Filters", "Pick up. Change how you get it", "Sort: Nearest", "Verified", "Open now"]) {
    expect(screen.getByLabelText(label)).toBeTruthy();
  }
  expect(screen.getByText("2 printers near you · prices are your total")).toBeTruthy();
  expect(screen.getByText(/^12 pages · A4 · B&W · Home printers show their barangay\./)).toBeTruthy();
  expect(screen.getByTestId("printer-map")).toBeTruthy();
  expect(screen.queryByText("Just print it")).toBeNull();
  expect(screen.queryByText("Or pick a printer")).toBeNull();
  expect(screen.queryByLabelText(/^Corner Print, shop\./)).toBeNull();
  expect(screen.queryByText(/No open printer fits/)).toBeNull();
});

it("says Deliver totals include delivery, and counts the Filters button", async () => {
  const read = printersRead([priced(14_700), priced(18_300, { supplierId: "shop_2", verificationLevel: "starter" })]);
  seedWhoPrints({ printers: read, shops: read.shops, printerFilters: { ...seedFilters(), verified: true, openNow: true } });
  await renderScreen(<PrinterStep />);
  expect(screen.getByText("1 printer delivers to you · totals include delivery")).toBeTruthy();
  expect(screen.getByText(/· to Home\. Home printers show their barangay only\.$/)).toBeTruthy();
  expect(screen.getByLabelText("Filters, 2 on")).toBeTruthy();
  expect(screen.getByLabelText("Verified").props.accessibilityState).toMatchObject({ checked: true });
});

it("offers Pick up when Deliver is under the minimum", async () => {
  // As GRIDGO sends them: each card marked under the minimum (gridgo-client#574).
  const short = { selectable: false, deliveryMinimumMet: false, unavailabilityReason: "express_delivery_minimum_not_met" } as const;
  const read = { ...printersRead([priced(600, short), priced(700, { supplierId: "shop_2", ...short })]), expressDeliveryMinimumMinor: 5000 };
  seedWhoPrints({ printers: read, shops: read.shops });
  await renderScreen(<PrinterStep />);
  expect(screen.getByText("Delivery needs ₱50 of printing")).toBeTruthy();
  expect(screen.getByText("Your order is ₱6 (12 pages). Add pages, or pick it up. Pick up has no minimum.")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Switch to Pick up · no minimum" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Go back and add pages" })).toBeTruthy();
});

it("A3 uses the same map with shops only", async () => {
  const read = printersRead([
    priced(6500, { paymentTiming: "after_acceptance" }),
    priced(7200, { supplierId: "home_1", printerType: "home", location: null, barangay: "Sample Hills" }),
  ]);
  seedWhoPrints({ fulfilment: "pickup", prints: [{ ...defaultPrint(WHO_PRINTS_FILE), paper: "a3", colour: "colour" }], printers: read, shops: read.shops });
  await renderScreen(<PrinterStep />);
  expect(screen.getByText("1 shop prints A3 · prices are your total")).toBeTruthy();
  expect(screen.getByText(/^12 sheets · A3 · colour\. Each shop sets its own A3 price\. Home printers do documents only\.$/)).toBeTruthy();
});

it("asks for a saved place before delivering", async () => {
  seedWhoPrints({ place: { lat: 7.07, lng: 125.61, label: "My location", addressId: null } });
  await renderScreen(<PrinterStep />);
  expect(screen.getByText("Where should it go?")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Choose a place" })).toBeTruthy();
});

function seedFilters() {
  return jest.requireActual("@/lib/printerMap").NO_FILTERS;
}

it("insets a big-order notice above the full-width printer map", async () => {
  const read = printersRead([priced(4350)]);
  seedWhoPrints({ fulfilment: "pickup", printers: read, shops: read.shops });
  usePlatformSettings.setState({ settings: { bigOrders: { enabled: true } } as PlatformSettings });
  jest.mocked(checkBigOrder).mockResolvedValue({ isBigOrder: true, triggers: [
    { serviceId: "ap_document_printing", subcategoryCode: "document_printing", express: "documents",
      serviceName: "Documents", orderedQuantity: 12, limitQuantity: 12, limitUnit: "pages" },
  ] });
  await renderScreen(<PrinterStep />);
  const notice = await screen.findByText("Big order · Documents · 12 pages");
  expect(notice.parent?.props.className).toContain("mx-4");
  expect(notice.parent?.props.className).toContain("mb-2");
  expect(screen.getByTestId("printer-map")).toBeTruthy();
});
