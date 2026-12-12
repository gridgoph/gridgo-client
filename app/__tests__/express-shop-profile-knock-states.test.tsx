import { screen, within } from "@testing-library/react-native";

import { PrinterStep } from "@/components/express/PrinterStep";
import * as api from "@/lib/api";
import { renderScreen } from "@/test/renderScreen";
import { knockCard, minutesFromNow, openKnockCard, seedKnockMap } from "@/test/knockFixtures";
import { closedProfileOf, setShopProfileSwitch } from "@/test/shopProfileFixtures";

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
  readExpressKnock: jest.fn(() => new Promise(() => undefined)),
}));

const KNOCK = /^Knock: ask/;

beforeEach(() => {
  setShopProfileSwitch(true);
  jest.mocked(api.getShopProfile).mockResolvedValue(closedProfileOf());
});

// Knock off, or an older server: the profile's bar is what the card shows, Order the regular way.
it("shows no Knock when the card offers none", async () => {
  seedKnockMap(knockCard(null));
  await renderScreen(<PrinterStep />);
  await openKnockCard();
  const profile = await screen.findByTestId("shop-profile");
  expect(within(profile).queryByRole("button", { name: KNOCK })).toBeNull();
  expect(within(profile).getByRole("button", { name: "Order the regular way" })).toBeTruthy();
  expect(within(profile).getByText("Your job")).toBeTruthy();
});

// A knock already waiting (sent from the card, or another phone): the profile shows the same waiting box.
it("shows the card's waiting knock in the profile", async () => {
  seedKnockMap(
    knockCard({ canKnock: false, reason: "knock_too_soon", id: "knk_1", status: "waiting", expiresAt: minutesFromNow(12), nextKnockAt: minutesFromNow(12), knocksLeftToday: 2 }),
  );
  await renderScreen(<PrinterStep />);
  await openKnockCard();
  const profile = await screen.findByTestId("shop-profile");
  expect(within(profile).getByTestId("knock-waiting")).toBeTruthy();
  expect(within(profile).getByText("Knocked Dara Blueprint")).toBeTruthy();
  // The waiting box names the job, so the bar's Your job line steps aside for the shop's work.
  expect(within(profile).queryByText("Your job")).toBeNull();
  expect(within(profile).getByRole("button", { name: "Try another shop" })).toBeTruthy();
});

// The daily limit: no Knock, the limit line, then the regular way, as on the card.
it("shows the limit line and the regular way at the daily limit", async () => {
  seedKnockMap(knockCard({ canKnock: false, reason: "knock_daily_limit", id: null, status: null, expiresAt: null, nextKnockAt: null, knocksLeftToday: 0 }));
  await renderScreen(<PrinterStep />);
  await openKnockCard();
  const profile = await screen.findByTestId("shop-profile");
  expect(within(profile).queryByRole("button", { name: KNOCK })).toBeNull();
  expect(within(profile).getByText("No knocks left today.")).toBeTruthy();
  expect(within(profile).getByRole("button", { name: "Order the regular way" })).toBeTruthy();
});
