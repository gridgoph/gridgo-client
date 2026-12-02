import { screen } from "@testing-library/react-native";

import { PrinterStep } from "@/components/express/PrinterStep";
import { NO_FILTERS } from "@/lib/printerMap";
import { renderScreen } from "@/test/renderScreen";
import { printerCard, printersRead, seedWhoPrints } from "@/test/whoPrintsFixtures";

jest.mock("expo-router", () => ({ useRouter: () => ({ push: jest.fn(), back: jest.fn() }) }));
jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  listAddresses: jest.fn(async () => []),
}));

// gridgo-client#498: a filter only narrows. When it empties the map, the
// empty state names it and turns it off in one tap.
it("names the filter that hid every printer", async () => {
  const starter = printerCard({ verificationLevel: "starter" });
  const read = printersRead([starter]);
  seedWhoPrints({ fulfilment: "pickup", printers: read, shops: read.shops, printerFilters: { ...NO_FILTERS, verified: true } });
  await renderScreen(<PrinterStep />);

  expect(screen.getByText("No printer matches your filters")).toBeTruthy();
  expect(screen.getByText("Verified hides every printer that can take this.")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Turn off Verified" })).toBeTruthy();
});
