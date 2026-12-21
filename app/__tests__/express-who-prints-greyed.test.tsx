import { fireEvent, screen } from "@testing-library/react-native";

import { PrinterStep } from "@/components/express/PrinterStep";
import { renderScreen } from "@/test/renderScreen";
import { printerCard, printersRead, seedWhoPrints } from "@/test/whoPrintsFixtures";

jest.mock("expo-router", () => ({ useRouter: () => ({ push: jest.fn(), back: jest.fn(), dismissTo: jest.fn() }) }));
jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  listAddresses: jest.fn(async () => []),
}));

// gridgo-client#498 (768E5AFA): the map opens with every printer that can
// take the order, near or far, no filter on; approved shops that cannot take
// this Express order are greyed after them, and a tap says why.
it("shows every printer by default, and a greyed shop says why with the regular way instead of Send", async () => {
  const near = printerCard({ supplierId: "near", name: "Near Print", distanceMeters: 400 });
  const far = printerCard({ supplierId: "far", name: "Far Print", distanceMeters: 24_000, verificationLevel: "starter", location: { lat: 7.25, lng: 125.45 } });
  const off = printerCard({
    supplierId: "off",
    name: "Sample Paper Shop",
    distanceMeters: 900,
    location: { lat: 7.075, lng: 125.615 },
    expressAvailable: false,
    unavailableReason: "express_off",
    selectable: false,
  });
  const read = printersRead([near, far, off]);
  seedWhoPrints({ fulfilment: "pickup", printers: read, shops: [near, far] });
  await renderScreen(<PrinterStep />);

  // No filter is on when the screen opens.
  expect(screen.getByRole("button", { name: "Filters" })).toBeTruthy();
  expect(screen.getByRole("checkbox", { name: "Verified" }).props.accessibilityState).toMatchObject({ checked: false });
  expect(screen.getByRole("checkbox", { name: "Open now" }).props.accessibilityState).toMatchObject({ checked: false });
  // Both printers count, the far one too; the greyed shop is pinned but not counted.
  expect(screen.getByText("2 printers near you · prices are your total")).toBeTruthy();
  const html = screen.getByTestId("printer-map").props.source.html as string;
  expect(html).toContain("Far Print");
  expect(html).toContain("No Express");

  fireEvent(screen.getByTestId("printer-map"), "message", { nativeEvent: { data: JSON.stringify({ type: "printer", id: "off" }) } });
  expect(await screen.findByText("Sample Paper Shop")).toBeTruthy();
  expect(screen.getByText("Not taking Express orders right now")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Order the regular way" })).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Review order" })).toBeNull();
});
