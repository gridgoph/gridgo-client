import { act, screen } from "@testing-library/react-native";

import { PrinterStep } from "@/components/express/PrinterStep";
import type { ExpressShop } from "@/lib/api";
import { defaultPrintV2 } from "@/lib/express";
import { specKey } from "@/lib/expressPreview";
import { PREVIEW_STALLED, useExpress } from "@/store/express";
import { renderScreen } from "@/test/renderScreen";
import { printerCard, printersRead, seedWhoPrints, WHO_PRINTS_FILE } from "@/test/whoPrintsFixtures";

jest.mock("expo-router", () => ({ useRouter: () => ({ push: jest.fn(), back: jest.fn(), dismissTo: jest.fn() }) }));
jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  listAddresses: jest.fn(async () => []),
}));

const PRINT = defaultPrintV2(WHO_PRINTS_FILE);
const PENDING_PREVIEW = { [specKey(PRINT)]: { fileId: WHO_PRINTS_FILE.fileId, analysisKey: "k".repeat(64), status: "pending" } };
const pending = (overrides: Partial<ExpressShop> = {}) => printerCard({ pricePending: true, quote: null, price: null, ...overrides });

/** "Who prints it?" for one document GRIDGO is still preparing. */
function seedPreparing(overrides: Parameters<typeof seedWhoPrints>[0] = {}) {
  seedWhoPrints({ fulfilment: "pickup", printVersion: 2, prints: [PRINT], previews: PENDING_PREVIEW, printers: null, shops: null, ...overrides });
}

// No test here presses anything: see "Running and testing" in AGENTS.md.

it("says it is finding printers, never 0 printers, while an older GRIDGO prepares the pages", async () => {
  seedPreparing({ shopsWhilePreparing: false });
  await renderScreen(<PrinterStep />);
  expect(screen.getByText("Finding printers…")).toBeTruthy();
  expect(screen.queryByText(/^0 printers/)).toBeNull();
});

it("keeps the shops on the map with Try again when the pages never finish preparing", async () => {
  const cards = [pending()];
  seedPreparing({ printers: { ...printersRead(cards), pricesPending: true }, shops: cards, previewError: PREVIEW_STALLED });
  await renderScreen(<PrinterStep />);
  expect(screen.getByText("Prices not ready yet")).toBeTruthy();
  expect(screen.getByText(PREVIEW_STALLED)).toBeTruthy();
  expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
  const html = screen.getByTestId("printer-map").props.source.html as string;
  expect(html).toContain("Corner Print");
});

it("says the pages are taking longer, with Try again, on an older GRIDGO that never listed shops", async () => {
  seedPreparing({ shopsWhilePreparing: false, previewError: PREVIEW_STALLED });
  await renderScreen(<PrinterStep />);
  expect(screen.getByText("Printers not loaded")).toBeTruthy();
  expect(screen.getByText(PREVIEW_STALLED)).toBeTruthy();
  expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
});

it("says no printer can take it only when GRIDGO lists no shop that offers the print", async () => {
  seedPreparing({ printers: { ...printersRead([]), pricesPending: true }, shops: [] });
  await renderScreen(<PrinterStep />);
  expect(screen.getByText("No printer can take these files right now")).toBeTruthy();
  expect(screen.queryByText(/finding prices/)).toBeNull();
});

it("fills the prices in once the preview settles", async () => {
  const priced = [printerCard({ price: { totalMinor: 4050, printedPages: 4, perPageMinor: 900, perPageMixed: false } })];
  seedPreparing({ printers: { ...printersRead([pending()]), pricesPending: true }, shops: [pending()] });
  await renderScreen(<PrinterStep />);
  expect(screen.getByText("1 printer near you · finding prices…")).toBeTruthy();
  expect(screen.getByTestId("printer-map").props.source.html as string).toContain("Finding price…");
  await act(async () =>
    useExpress.setState({
      previews: { [specKey(PRINT)]: { ...PENDING_PREVIEW[specKey(PRINT)], status: "ready", outputFileId: "file_out", pages: [] } },
      printers: printersRead(priced),
      shops: priced,
    }),
  );
  // The pins are redrawn in the live map page; the panel shows the priced read.
  expect(await screen.findByText("1 printer near you · prices are your total")).toBeTruthy();
});
