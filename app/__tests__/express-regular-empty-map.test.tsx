import { screen } from "@testing-library/react-native";

import { PrinterStep } from "@/components/express/PrinterStep";
import { REGULAR_BLOCKED } from "@/lib/howSoon";
import { useExpress } from "@/store/express";
import { renderScreen } from "@/test/renderScreen";
import { printersRead, seedWhoPrints } from "@/test/whoPrintsFixtures";

jest.mock("expo-router", () => ({
  useRouter: () => ({ push: jest.fn(), back: jest.fn(), dismissTo: jest.fn(), dismiss: jest.fn(), replace: jest.fn(), navigate: jest.fn() }),
}));
jest.mock("@/lib/api", () => ({ ...jest.requireActual("@/lib/api"), listAddresses: jest.fn(async () => []) }));

// An empty map never offers the regular way, so an unsettled Ask adds nothing there.
it("offers no regular way on an empty map, with or without an unsettled Ask", async () => {
  seedWhoPrints({ fulfilment: "pickup", printers: printersRead([]), shops: [] });
  useExpress.setState({ askSends: { k: { body: {} as never, key: "idem" } } });
  await renderScreen(<PrinterStep />);

  expect(await screen.findByText("No printer can take these files right now")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Order the regular way" })).toBeNull();
  expect(screen.queryByText(REGULAR_BLOCKED)).toBeNull();
});
