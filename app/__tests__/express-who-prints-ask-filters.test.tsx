import { fireEvent, screen } from "@testing-library/react-native";

import { PrinterStep } from "@/components/express/PrinterStep";
import { renderScreen } from "@/test/renderScreen";
import { printerCard, printersRead, seedWhoPrints } from "@/test/whoPrintsFixtures";

jest.mock("expo-router", () => ({ useRouter: () => ({ push: jest.fn(), back: jest.fn(), dismissTo: jest.fn() }) }));
jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  listAddresses: jest.fn(async () => []),
}));

// Filters counts priced + Ask-price shops together, matching Sort and the map. One press in this file.
it("counts priced and Ask-price shops together in Filters", async () => {
  const priced = (supplierId: string) =>
    printerCard({
      supplierId,
      price: { totalMinor: 2500, printedPages: 5, perPageMinor: 400, perPageMixed: false },
    });
  const ask = (supplierId: string) =>
    printerCard({
      supplierId,
      askPrice: true,
      expressAvailable: false,
      selectable: false,
      price: null,
      quote: null,
    });
  const allPriced = [priced("p1"), priced("p2"), priced("p3")];
  const read = printersRead([...allPriced, ask("a1"), ask("a2")]);
  seedWhoPrints({ fulfilment: "pickup", printers: read, shops: allPriced });

  await renderScreen(<PrinterStep />);
  await fireEvent.press(screen.getByRole("button", { name: "Filters" }));
  expect(await screen.findByText("Show 5 printers")).toBeTruthy();
});
