import { act, fireEvent, screen } from "@testing-library/react-native";

import { PrinterStep } from "@/components/express/PrinterStep";
import { useExpressPrinterRead } from "@/hooks/useExpressPrinterRead";
import * as api from "@/lib/api";
import { retryPrinters } from "@/store/express";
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
const ASKED = printerCard({ supplierId: "shop_ask", name: "Ask Print", askPrice: true, price: null, quote: null });

function Route() {
  useExpressPrinterRead(true);
  return <PrinterStep />;
}

// Third review of #547: an open Ask price card gets the priced card's treatment.
it("says a failed read of the same place over an open Ask price card, with Try again, and holds Ask", async () => {
  const reads = holdPrinterReads(jest.mocked(api.readExpressPrinters));
  seedWhoPrints({ fulfilment: "pickup", place: HOME, printers: null, shops: null });
  await renderScreen(<Route />);
  await act(async () => reads[0].resolve(printersRead([ASKED])));
  fireEvent(screen.getByTestId("printer-map"), "message", { nativeEvent: { data: JSON.stringify({ type: "printer", id: "shop_ask" }) } });
  expect(await screen.findByText("Ask this shop")).toBeTruthy();

  await act(async () => void retryPrinters());
  await act(async () => reads[1].reject(new api.ApiError(500, { error: "boom" })));
  expect(await screen.findByRole("button", { name: "Try again" })).toBeTruthy();
  const ask = screen.getByRole("button", { name: "Ask this shop" });
  expect(ask.props.accessibilityState).toMatchObject({ disabled: true });
  expect(ask.props.accessibilityHint).toBe("You can send once the printers are updated");
});
