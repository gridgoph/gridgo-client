import { fireEvent, screen, waitFor } from "@testing-library/react-native";

import { PrinterStep } from "@/components/express/PrinterStep";
import { useExpress } from "@/store/express";
import { renderScreen } from "@/test/renderScreen";
import { printersRead, seedWhoPrints } from "@/test/whoPrintsFixtures";

jest.mock("expo-router", () => ({ useRouter: () => ({ push: jest.fn(), back: jest.fn(), replace: jest.fn() }) }));
jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  listAddresses: jest.fn(async () => []),
  rerouteExpress: jest.fn(),
}));

// Review of #555 (B4): a real zero offers Pick up only where the request can still change how it is got.
it("offers Pick up on a fresh delivery request that found no printer", async () => {
  seedWhoPrints({ printers: printersRead([]), shops: [] });
  await renderScreen(<PrinterStep />);
  expect(screen.getByText("No printer can take these files right now")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Switch to Pick up" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
});

it("never offers Pick up on a delivery already placed, sent to the reroute map", async () => {
  seedWhoPrints({
    printers: printersRead([]),
    shops: [],
    rerouteFor: { orderId: "order_1", requestId: "order_1", scoped: true } as never,
  });
  await renderScreen(<PrinterStep />);
  expect(screen.getByText("No printer can take these files right now")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Switch to Pick up" })).toBeNull();
  expect(screen.queryByText(/Try Pick up/)).toBeNull();
  expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
});

// Presses: last in this file.
it("switches a fresh request to Pick up from the zero result", async () => {
  seedWhoPrints({ printers: printersRead([]), shops: [] });
  await renderScreen(<PrinterStep />);
  fireEvent.press(screen.getByRole("button", { name: "Switch to Pick up" }));
  await waitFor(() => expect(useExpress.getState().fulfilment).toBe("pickup"));
});
