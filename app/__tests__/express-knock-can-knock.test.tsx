import { fireEvent, screen } from "@testing-library/react-native";

import { PrinterStep } from "@/components/express/PrinterStep";
import * as api from "@/lib/api";
import { renderScreen } from "@/test/renderScreen";
import { knockCard, minutesFromNow, openKnockCard, seedKnockMap, waitingKnock, opensWords } from "@/test/knockFixtures";

jest.mock("expo-router", () => ({
  useRouter: () => ({ push: jest.fn(), back: jest.fn(), dismissTo: jest.fn(), dismiss: jest.fn(), replace: jest.fn() }),
}));
jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  listAddresses: jest.fn(async () => []),
  deadlineDays: jest.fn(async () => ({ days: [] })),
  recordFunnel: jest.fn(async () => undefined),
  discardExpressDraft: jest.fn(async () => undefined),
  createExpressDraft: jest.fn(),
  createExpressKnock: jest.fn(),
}));

const KNOCK = /^Knock: ask Dara Blueprint to take it/;

// Knock off, or an older server: the closed card is today's, with no Knock.
it("draws today's closed card when the server sends no knock facts", async () => {
  seedKnockMap(knockCard(null, { nextOpeningAt: undefined }));
  await renderScreen(<PrinterStep />);
  await openKnockCard();
  expect(await screen.findByText("Closed now")).toBeTruthy();
  expect(screen.getByText("Shop · 8.2 km")).toBeTruthy();
  expect(screen.queryByRole("button", { name: KNOCK })).toBeNull();
  expect(screen.getByRole("button", { name: "Order the regular way" })).toBeTruthy();
});

// CEO screen 1, with answer Q4's line in place of "Not taking Express".
it("offers Knock above Order the regular way on a closed shop's card", async () => {
  seedKnockMap();
  await renderScreen(<PrinterStep />);
  await openKnockCard();
  expect(await screen.findByText(`Shop · 8.2 km · ${opensWords()}`)).toBeTruthy();
  expect(screen.getByText(`Closed today · ${opensWords()}`)).toBeTruthy();
  expect(screen.queryByText(/Not taking Express/)).toBeNull();
  expect(screen.getByRole("button", { name: "Knock: ask Dara Blueprint to take it. Dara Blueprint gets one alert about your job" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Order the regular way" })).toBeTruthy();
});

it("makes a knock draft, knocks once, and shows the waiting card", async () => {
  jest.mocked(api.createExpressDraft).mockResolvedValue({ cartId: "cart_knock" } as api.ExpressDraft);
  jest.mocked(api.createExpressKnock).mockResolvedValue({
    knock: waitingKnock({ createdAt: minutesFromNow(0), expiresAt: minutesFromNow(15) }),
    nextKnockAt: minutesFromNow(15),
    knocksLeftToday: 2,
  });
  seedKnockMap();
  await renderScreen(<PrinterStep />);
  await openKnockCard();
  await fireEvent.press(await screen.findByRole("button", { name: KNOCK }));

  expect(await screen.findByText("Knocked Dara Blueprint")).toBeTruthy();
  expect(api.createExpressDraft).toHaveBeenCalledTimes(1);
  expect(api.createExpressDraft).toHaveBeenCalledWith(expect.objectContaining({ supplierId: "dara", knock: true, fulfillmentMode: "pickup" }));
  expect(api.createExpressKnock).toHaveBeenCalledTimes(1);
  expect(api.createExpressKnock).toHaveBeenCalledWith({ cartId: "cart_knock", supplierId: "dara" });
  expect(screen.getByText("2 sheets A1 Whiteprint · pick up. We'll tell you as soon as they answer.")).toBeTruthy();
  expect(screen.getByText("Waiting 1 of 15 min")).toBeTruthy();
  expect(screen.getByText("You can knock Dara Blueprint again in 15 min. 2 knocks left today.")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Try another shop" })).toBeTruthy();
  // Screen 2 has no regular way while the knock waits.
  expect(screen.queryByRole("button", { name: "Order the regular way" })).toBeNull();
});
