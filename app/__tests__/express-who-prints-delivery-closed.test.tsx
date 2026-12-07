import { screen } from "@testing-library/react-native";

import { PrinterStep } from "@/components/express/PrinterStep";
import type { HubSchedule, PlatformSettings } from "@/lib/api";
import { usePlatformSettings } from "@/store/platformSettings";
import { renderScreen } from "@/test/renderScreen";
import { printerCard, printersRead, seedWhoPrints } from "@/test/whoPrintsFixtures";

jest.mock("expo-router", () => ({
  useRouter: () => ({ push: jest.fn(), back: jest.fn(), dismissTo: jest.fn(), dismiss: jest.fn(), replace: jest.fn() }),
}));
jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  listAddresses: jest.fn(async () => []),
  deadlineDays: jest.fn(async () => ({ days: [] })),
  recordFunnel: jest.fn(async () => undefined),
  discardExpressDraft: jest.fn(async () => undefined),
}));

const schedule = {
  utcOffsetMinutes: 480,
  week: [1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, opensMinute: 480, closesMinute: 1020 })),
} as unknown as HubSchedule;

// gg-e2e-dev-run-e C12 (shots 289, 290): Deliver at 7 PM on a Monday, both
// shops open all day, GRIDGO closed. No presses in this file.
it("says when delivery opens and offers Pick up to look, and calls no shop Closed", async () => {
  jest.spyOn(Date, "now").mockReturnValue(Date.parse("2026-12-07T19:00:00+08:00"));
  usePlatformSettings.setState({ settings: { operatingHours: { timeZone: "Asia/Manila", schedule, artworkReviewMinutes: 60 } } as PlatformSettings });
  const off = (supplierId: string, name: string) =>
    printerCard({ supplierId, name, expressAvailable: false, unavailableReason: "closed_now", selectable: false });
  seedWhoPrints({ fulfilment: "delivery", printers: printersRead([off("lovis", "Lovis"), off("dara", "Dara")]), shops: [] });
  await renderScreen(<PrinterStep />);

  expect(screen.getByText("No printer can take this Express order")).toBeTruthy();
  expect(screen.getByText("Delivery opens at 8:00 AM tomorrow. Switch to Pick up to see which shops can take it now.")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Switch to Pick up" })).toBeTruthy();
  expect(screen.queryByText(/available now/)).toBeNull();
  expect(screen.queryByText(/Tap one to see why/)).toBeNull();
});

// Second review of #568: the settings read failed, so GRIDGO's hours are unknown.
it("with no hours loaded, calls no shop Closed and names no time", async () => {
  usePlatformSettings.setState({ settings: null });
  const off = (supplierId: string, name: string) =>
    printerCard({ supplierId, name, expressAvailable: false, unavailableReason: "closed_now", selectable: false });
  seedWhoPrints({ fulfilment: "delivery", printers: printersRead([off("lovis", "Lovis"), off("dara", "Dara")]), shops: [] });
  await renderScreen(<PrinterStep />);
  expect(screen.getByText("Delivery is not available right now. Switch to Pick up to see which shops can take it now.")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Switch to Pick up" })).toBeTruthy();
});
