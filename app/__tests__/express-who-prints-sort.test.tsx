import { fireEvent, screen } from "@testing-library/react-native";

import { PrinterStep } from "@/components/express/PrinterStep";
import { renderScreen } from "@/test/renderScreen";
import { seedWhoPrints } from "@/test/whoPrintsFixtures";

jest.mock("expo-router", () => ({ useRouter: () => ({ push: jest.fn(), back: jest.fn() }) }));
jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  listAddresses: jest.fn(async () => []),
}));

// gridgo-client#478 (1A336F51). One press.
it("the Sort chip opens the five sorts and says a decline follows them", async () => {
  seedWhoPrints({ fulfilment: "pickup" });
  await renderScreen(<PrinterStep />);
  fireEvent.press(screen.getByLabelText("Sort: Nearest"));
  expect(await screen.findByText("Sort by")).toBeTruthy();
  for (const label of ["Nearest", "Cheapest total", "Top rated", "Shortest line", "Ready soonest"]) {
    expect(screen.getByRole("radio", { name: new RegExp(`^${label}\\.`) })).toBeTruthy();
  }
  expect(screen.getByRole("radio", { name: /^Nearest\./ }).props.accessibilityState).toMatchObject({ selected: true });
  expect(screen.getByText("If a shop declines, we send your order to the next one in this order.")).toBeTruthy();
});
