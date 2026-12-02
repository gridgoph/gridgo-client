import { fireEvent, screen } from "@testing-library/react-native";

import { PrinterStep } from "@/components/express/PrinterStep";
import { renderScreen } from "@/test/renderScreen";
import { printerCard, printersRead, seedWhoPrints } from "@/test/whoPrintsFixtures";

jest.mock("expo-router", () => ({ useRouter: () => ({ push: jest.fn(), back: jest.fn() }) }));
jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  listAddresses: jest.fn(async () => []),
}));

// gridgo-client#499 (6BACB8FC): "Change" under Pick up or deliver did
// nothing. The place list opened, then the closing Pick up panel's slide-out
// shut it again. Two presses, so this is the only test in the file.
it("Change in the Pick up panel opens the place list and keeps it open", async () => {
  const read = printersRead([printerCard({ supplierId: "shop_b" })]);
  seedWhoPrints({ fulfilment: "pickup", printers: read, shops: read.shops });
  await renderScreen(<PrinterStep />);

  fireEvent.press(screen.getByRole("button", { name: "Pick up. Change how you get it" }));
  fireEvent.press(await screen.findByRole("button", { name: "Near Home. Change" }));

  expect(await screen.findByText("Use my location")).toBeTruthy();
  // Long after both slides have finished, the place list is still there.
  await new Promise((resolve) => setTimeout(resolve, 400));
  expect(screen.getByText("Use my location")).toBeTruthy();
  expect(screen.queryByText("Collect it yourself · no minimum")).toBeNull();
});
