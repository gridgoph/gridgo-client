import { fireEvent, screen, within } from "@testing-library/react-native";

import { PrinterStep } from "@/components/express/PrinterStep";
import * as api from "@/lib/api";
import type { HubSchedule, PlatformSettings } from "@/lib/api";
import { usePlatformSettings } from "@/store/platformSettings";
import { renderScreen } from "@/test/renderScreen";
import { closedProfileOf, closedShopCard, setShopProfileSwitch } from "@/test/shopProfileFixtures";
import { printersRead, seedWhoPrints } from "@/test/whoPrintsFixtures";

jest.mock("expo-router", () => ({
  useRouter: () => ({ push: jest.fn(), back: jest.fn(), dismissTo: jest.fn(), dismiss: jest.fn(), replace: jest.fn() }),
}));
jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  listAddresses: jest.fn(async () => []),
  deadlineDays: jest.fn(async () => ({ days: [] })),
  recordFunnel: jest.fn(async () => undefined),
  discardExpressDraft: jest.fn(async () => undefined),
  getShopProfile: jest.fn(),
}));

const schedule = {
  utcOffsetMinutes: 480,
  week: [1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, opensMinute: 480, closesMinute: 1020 })),
} as unknown as HubSchedule;

// Review of #619, F3: with GRIDGO's delivery paused on Deliver, the profile says why
// as the card does, and still never says the shop cannot take Express.
it("shows the card's delivery pause line in a closed shop's profile", async () => {
  jest.spyOn(Date, "now").mockReturnValue(Date.parse("2026-12-07T19:00:00+08:00"));
  usePlatformSettings.setState({ settings: { operatingHours: { timeZone: "Asia/Manila", schedule, artworkReviewMinutes: 60 } } as PlatformSettings });
  setShopProfileSwitch(true);
  jest.mocked(api.getShopProfile).mockResolvedValue(closedProfileOf());
  // Open by its own hours; only GRIDGO's delivery is off.
  const paused = closedShopCard({ isOpenNow: true, openStatus: "open" });
  seedWhoPrints({ fulfilment: "delivery", printers: printersRead([paused]), shops: [] });
  await renderScreen(<PrinterStep />);
  fireEvent(screen.getByTestId("printer-map"), "message", { nativeEvent: { data: JSON.stringify({ type: "printer", id: "shop_closed" }) } });
  const profile = await screen.findByTestId("shop-profile");
  expect(within(profile).getByTestId("shop-profile-pause")).toBeTruthy();
  expect(within(profile).getByText("Delivery opens at 8:00 AM tomorrow. Switch to Pick up to see which shops can take it now.")).toBeTruthy();
  expect(within(profile).getByRole("button", { name: "Order the regular way" })).toBeTruthy();
  expect(within(profile).queryByText(/can't take|Not taking/i)).toBeNull();
});

it("shows no pause line on Pick up", async () => {
  jest.spyOn(Date, "now").mockReturnValue(Date.parse("2026-12-07T19:00:00+08:00"));
  usePlatformSettings.setState({ settings: { operatingHours: { timeZone: "Asia/Manila", schedule, artworkReviewMinutes: 60 } } as PlatformSettings });
  setShopProfileSwitch(true);
  jest.mocked(api.getShopProfile).mockResolvedValue(closedProfileOf());
  seedWhoPrints({ fulfilment: "pickup", printers: printersRead([closedShopCard()]), shops: [] });
  await renderScreen(<PrinterStep />);
  fireEvent(screen.getByTestId("printer-map"), "message", { nativeEvent: { data: JSON.stringify({ type: "printer", id: "shop_closed" }) } });
  await screen.findByTestId("shop-profile");
  expect(screen.queryByTestId("shop-profile-pause")).toBeNull();
});
