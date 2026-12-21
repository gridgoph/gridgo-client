import { act, screen } from "@testing-library/react-native";

import { PrinterStep } from "@/components/express/PrinterStep";
import type { ExpressShop } from "@/lib/api";
import { defaultPrintV2 } from "@/lib/express";
import { specKey } from "@/lib/expressPreview";
import { PREVIEW_STALLED, printsKey, useExpress } from "@/store/express";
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

it("says it is looking for printers, never 0 printers, while an older GRIDGO prepares the pages", async () => {
  seedPreparing({ shopsWhilePreparing: false });
  await renderScreen(<PrinterStep />);
  expect(screen.getByText("Looking for printers near you…")).toBeTruthy();
  expect(screen.queryByText(/^0 printers/)).toBeNull();
});

it("places an unpriced directory pin until the file-aware read returns its own list", async () => {
  seedPreparing();
  await renderScreen(<PrinterStep locations={[{
    supplierId: "public_shop", name: "Directory Print", printerType: "shop", barangay: null,
    location: { lat: 7.07, lng: 125.6, label: "Counter" }, availability: "closed_now",
  }]} />);
  expect(screen.getByText("Checking printers for your files…")).toBeTruthy();
  expect(screen.getByTestId("printer-map").props.source.html).toContain("Directory Print");
  expect(screen.queryByText("Review order")).toBeNull();
  await act(async () => useExpress.setState({ printers: printersRead([]), shops: [] }));
  expect(await screen.findByText("No printer can take these files right now")).toBeTruthy();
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
  // A real zero is not a dead end (UX review of #547): it asks again in one tap.
  expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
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

// UX review of #529 (red): A4 -> A3 showed "36 shops print A3" from the A4 read.
it("never shows the previous print's shops, count or prices under a changed print", async () => {
  const a4Cards = [printerCard({ supplierId: "a4_only", name: "A4 Only Print", price: { totalMinor: 1100, printedPages: 4, perPageMinor: 200, perPageMixed: false } })];
  const a3Print = { ...PRINT, paper: "a3" as const };
  seedPreparing({
    prints: [a3Print],
    previews: { [specKey(a3Print)]: PENDING_PREVIEW[specKey(PRINT)] },
    printers: printersRead(a4Cards),
    printersFor: printsKey([PRINT]),
    shops: a4Cards,
  });
  await renderScreen(<PrinterStep />);
  expect(screen.getByText("Looking for shops that print A3…")).toBeTruthy();
  expect(screen.queryByText(/shops? prints? A3/)).toBeNull();
  expect(screen.getByTestId("printer-map").props.source.html as string).not.toContain("A4 Only Print");

  const a3Cards = [pending({ supplierId: "a3_shop", name: "A3 Print" })];
  await act(async () =>
    useExpress.setState({ printers: { ...printersRead(a3Cards), pricesPending: true }, printersFor: printsKey([a3Print]), shops: a3Cards }),
  );
  expect(await screen.findByText("1 shop prints A3 · finding prices…")).toBeTruthy();
});
