import { act, fireEvent, screen } from "@testing-library/react-native";

import { PrinterStep } from "@/components/express/PrinterStep";
import { useExpressPrinterRead } from "@/hooks/useExpressPrinterRead";
import * as api from "@/lib/api";
import { retryPrinters, useExpress } from "@/store/express";
import { holdPrinterReads } from "@/test/heldPrinterReads";
import { renderScreen } from "@/test/renderScreen";
import { printerCard, printersRead, seedWhoPrints } from "@/test/whoPrintsFixtures";

jest.mock("expo-router", () => ({ useRouter: () => ({ push: jest.fn(), back: jest.fn(), dismissTo: jest.fn() }) }));
jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  listAddresses: jest.fn(async () => []),
  readExpressPrinters: jest.fn(),
}));

const HOME = { lat: 7.07, lng: 125.61, label: "Home", addressId: "addr_1" };
const PRICED = printerCard({ price: { totalMinor: 4050, printedPages: 4, perPageMinor: 900, perPageMixed: false } });

function Route() {
  useExpressPrinterRead(true);
  return <PrinterStep />;
}

let reads: ReturnType<typeof holdPrinterReads>;
beforeEach(() => {
  jest.clearAllMocks();
  reads = holdPrinterReads(jest.mocked(api.readExpressPrinters));
});

const sendOrder = () => screen.getByRole("button", { name: "Review order" });

// Re-review of #547: an open card must follow the search under it.
it("holds Send on an open card while the same place is read again, and says a failed read over it with Try again", async () => {
  seedWhoPrints({ fulfilment: "pickup", place: HOME, printers: null, shops: null });
  await renderScreen(<Route />);
  await act(async () => reads[0].resolve(printersRead([PRICED])));
  fireEvent(screen.getByTestId("printer-map"), "message", { nativeEvent: { data: JSON.stringify({ type: "printer", id: "shop_1" }) } });
  expect((await screen.findByRole("button", { name: "Review order" })).props.accessibilityState).toMatchObject({ disabled: false });

  await act(async () => void retryPrinters());
  expect(sendOrder().props.accessibilityState).toMatchObject({ disabled: true });

  await act(async () => reads[1].reject(new api.ApiError(500, { error: "boom" })));
  expect(await screen.findByRole("button", { name: "Try again" })).toBeTruthy();
  expect(sendOrder().props.accessibilityState).toMatchObject({ disabled: true });
  expect(useExpress.getState().step).toBe("printer");
});

// Two presses, so it goes last (see "Running and testing" in AGENTS.md).
it("lets the card send again once Try again over it brings the printers back", async () => {
  seedWhoPrints({ fulfilment: "pickup", place: HOME, printers: null, shops: null });
  await renderScreen(<Route />);
  await act(async () => reads[0].resolve(printersRead([PRICED])));
  fireEvent(screen.getByTestId("printer-map"), "message", { nativeEvent: { data: JSON.stringify({ type: "printer", id: "shop_1" }) } });
  await screen.findByRole("button", { name: "Review order" });
  await act(async () => void retryPrinters());
  await act(async () => reads[1].reject(new api.ApiError(500, { error: "boom" })));
  fireEvent.press(await screen.findByRole("button", { name: "Try again" }));
  expect(reads).toHaveLength(3);
  await act(async () => reads[2].resolve(printersRead([PRICED])));
  expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
  expect(sendOrder().props.accessibilityState).toMatchObject({ disabled: false });
});
