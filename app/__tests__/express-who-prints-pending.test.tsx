import { fireEvent, screen } from "@testing-library/react-native";

import { PrinterStep } from "@/components/express/PrinterStep";
import type { ExpressShop } from "@/lib/api";
import { defaultPrintV2 } from "@/lib/express";
import { specKey } from "@/lib/expressPreview";
import { renderScreen } from "@/test/renderScreen";
import { printerCard, printersRead, seedWhoPrints, WHO_PRINTS_FILE } from "@/test/whoPrintsFixtures";

jest.mock("expo-router", () => ({ useRouter: () => ({ push: jest.fn(), back: jest.fn(), dismissTo: jest.fn() }) }));
jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  listAddresses: jest.fn(async () => []),
}));

// Mark's decision (4 Dec 2026, gridgo-api#543): the shops that offer the
// print are on the map at once, each "Finding price…" until the preview
// settles, and none can be sent the order before it is priced.
it("shows the offering shops while the pages prepare, and a pending card cannot be sent", async () => {
  const print = defaultPrintV2(WHO_PRINTS_FILE);
  const pending = (overrides: Partial<ExpressShop>) => printerCard({ pricePending: true, quote: null, price: null, ...overrides });
  const cards = [pending({}), pending({ supplierId: "shop_2", name: "Second Print", location: { lat: 7.08, lng: 125.62 } })];
  const read = { ...printersRead(cards), pricesPending: true };
  seedWhoPrints({
    fulfilment: "pickup",
    printVersion: 2,
    prints: [print],
    previews: { [specKey(print)]: { fileId: WHO_PRINTS_FILE.fileId, analysisKey: "k".repeat(64), status: "pending" } },
    printers: read,
    shops: cards,
  });
  await renderScreen(<PrinterStep />);

  expect(screen.getByText("2 printers near you · finding prices…")).toBeTruthy();
  expect(screen.queryByText(/^0 printers/)).toBeNull();
  const html = screen.getByTestId("printer-map").props.source.html as string;
  expect(html).toContain("Second Print");
  expect(html).toContain("Finding price…");

  fireEvent(screen.getByTestId("printer-map"), "message", { nativeEvent: { data: JSON.stringify({ type: "printer", id: "shop_2" }) } });
  expect(await screen.findByText("Second Print")).toBeTruthy();
  expect(screen.getByText("Finding price…")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Review order" }).props.accessibilityState).toMatchObject({ disabled: true });
  // A screen reader hears why, not only "dimmed".
  expect(screen.getByRole("button", { name: "Review order" }).props.accessibilityHint).toBe("You can send once the price is ready");
});
