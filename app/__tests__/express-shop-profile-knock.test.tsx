import { fireEvent, screen, within } from "@testing-library/react-native";

import { PrinterStep } from "@/components/express/PrinterStep";
import * as api from "@/lib/api";
import { renderScreen } from "@/test/renderScreen";
import { knockCard, minutesFromNow, openKnockCard, seedKnockMap, waitingKnock } from "@/test/knockFixtures";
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
  createExpressDraft: jest.fn(),
  createExpressKnock: jest.fn(),
}));

const KNOCK = /^Knock: ask Dara Blueprint to take it/;

beforeEach(() => {
  jest.clearAllMocks();
  setShopProfileSwitch(true);
  jest.mocked(api.getShopProfile).mockResolvedValue(closedProfileOf());
});

// 82A2F879 C5: a closed shop that can be knocked shows the map card's own Knock in the profile's bottom bar.
it("offers Knock above Order the regular way in a closed shop's profile", async () => {
  seedKnockMap(knockCard());
  await renderScreen(<PrinterStep />);
  await openKnockCard();
  const profile = await screen.findByTestId("shop-profile");
  expect(within(profile).getByRole("button", { name: "Knock: ask Dara Blueprint to take it. Dara Blueprint gets one alert about your job" })).toBeTruthy();
  expect(within(profile).getByRole("button", { name: "Order the regular way" })).toBeTruthy();
  expect(screen.queryByText(/can't take|Not taking/i)).toBeNull();
});

// One press: the same draft and knock the card sends, and the same waiting box, in the profile. Last in this file.
it("knocks once from the profile and shows the waiting box there", async () => {
  jest.mocked(api.createExpressDraft).mockResolvedValue({ cartId: "cart_knock" } as api.ExpressDraft);
  jest.mocked(api.createExpressKnock).mockResolvedValue({
    knock: waitingKnock({ createdAt: minutesFromNow(0), expiresAt: minutesFromNow(15) }),
    nextKnockAt: minutesFromNow(15),
    knocksLeftToday: 2,
  });
  seedKnockMap(knockCard());
  await renderScreen(<PrinterStep />);
  await openKnockCard();
  await screen.findByTestId("shop-profile");
  await fireEvent.press(await screen.findByRole("button", { name: KNOCK }));

  expect(await screen.findByText("Knocked Dara Blueprint")).toBeTruthy();
  expect(within(screen.getByTestId("shop-profile")).getByTestId("knock-waiting")).toBeTruthy();
  expect(api.createExpressDraft).toHaveBeenCalledTimes(1);
  expect(api.createExpressDraft).toHaveBeenCalledWith(expect.objectContaining({ supplierId: "dara", knock: true }));
  expect(api.createExpressKnock).toHaveBeenCalledTimes(1);
  expect(api.createExpressKnock).toHaveBeenCalledWith({ cartId: "cart_knock", supplierId: "dara" });
  expect(screen.getByRole("button", { name: "Try another shop" })).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Order the regular way" })).toBeNull();
  expect(api.getShopProfile).toHaveBeenCalledTimes(1);
});
