import { fireEvent, screen } from "@testing-library/react-native";

import { PrinterStep } from "@/components/express/PrinterStep";
import { useExpressPrinterRead } from "@/hooks/useExpressPrinterRead";
import * as api from "@/lib/api";
import { holdPrinterReads } from "@/test/heldPrinterReads";
import { renderScreen } from "@/test/renderScreen";
import { seedWhoPrints } from "@/test/whoPrintsFixtures";

jest.mock("expo-router", () => ({ useRouter: () => ({ push: jest.fn(), back: jest.fn(), dismissTo: jest.fn() }) }));
jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  listAddresses: jest.fn(async () => []),
  readExpressPrinters: jest.fn(),
}));

const HOME = { lat: 7.07, lng: 125.61, label: "Home", addressId: "addr_1" };

function Route() {
  useExpressPrinterRead(true);
  return <PrinterStep />;
}

beforeEach(() => {
  jest.clearAllMocks();
  holdPrinterReads(jest.mocked(api.readExpressPrinters));
});

// Review of #547: under a screen that covers the route, the rings and the sweep rest.
it("rests the map's rings while the screen is covered, keeping the words", async () => {
  seedWhoPrints({ fulfilment: "pickup", place: HOME, printers: null, shops: null });
  await renderScreen(<PrinterStep focused={false} />);
  expect(screen.getByText("Looking for printers near you…")).toBeTruthy();
  const html = screen.getByTestId("printer-map").props.source.html as string;
  expect(html).toContain('"searching":true');
  expect(html).toContain('"reduceMotion":true');
});

// Review of #547: Sort said "Show 0 print shops" while the sheet was still looking.
it("offers Sort with no count while the first read is out", async () => {
  seedWhoPrints({ fulfilment: "pickup", place: HOME, printers: null, shops: null });
  await renderScreen(<Route />);
  fireEvent.press(screen.getByRole("button", { name: "Sort: Nearest" }));
  expect(await screen.findByText("Show print shops")).toBeTruthy();
  expect(screen.queryByText(/Show \d+ print/)).toBeNull();
});

it("offers Filters with no count, histogram or price while the first read is out", async () => {
  seedWhoPrints({ fulfilment: "pickup", place: HOME, printers: null, shops: null });
  await renderScreen(<Route />);
  fireEvent.press(screen.getByRole("button", { name: "Filters" }));
  expect(await screen.findByText("Show printers")).toBeTruthy();
  expect(screen.getByText("Prices show once GRIDGO has found the printers.")).toBeTruthy();
  expect(screen.queryByText(/Show \d+ printer/)).toBeNull();
});
