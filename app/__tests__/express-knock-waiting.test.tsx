import { screen } from "@testing-library/react-native";

import { PrinterStep } from "@/components/express/PrinterStep";
import * as api from "@/lib/api";
import { renderScreen } from "@/test/renderScreen";
import { KNOCKABLE, knockCard, minutesFromNow, openKnockCard, seedKnockMap, waitingKnock, opensWords } from "@/test/knockFixtures";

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
  readExpressKnock: jest.fn(),
}));

// CEO screen 2: the wait and the next knock count down on the phone clock.
it("shows Waiting 2 of 15 min and when the client can knock again", async () => {
  seedKnockMap(knockCard(), { knock: waitingKnock(), nextKnockAt: minutesFromNow(12.5), knocksLeftToday: 2 });
  await renderScreen(<PrinterStep />);
  await openKnockCard();
  expect(await screen.findByText("Knocked Dara Blueprint")).toBeTruthy();
  expect(screen.getByText("Waiting 2 of 15 min")).toBeTruthy();
  expect(screen.getByText("You can knock Dara Blueprint again in 13 min. 2 knocks left today.")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Try another shop" })).toBeTruthy();
  expect(screen.queryByRole("button", { name: /^Knock:/ })).toBeNull();
  // Nothing is read while it waits: no polling.
  expect(api.readExpressKnock).not.toHaveBeenCalled();
});

// The card's own state, as the map read it (S7), when this phone sent no knock.
it("shows a knock sent earlier from the card's own facts", async () => {
  seedKnockMap(
    knockCard({ canKnock: false, reason: "knock_too_soon", id: "knk_7", status: "waiting", expiresAt: minutesFromNow(10.5), nextKnockAt: minutesFromNow(10.5), knocksLeftToday: 1 }),
  );
  await renderScreen(<PrinterStep />);
  await openKnockCard();
  expect(await screen.findByText("Knocked Dara Blueprint")).toBeTruthy();
  expect(screen.getByText("Waiting · 11 min left")).toBeTruthy();
  expect(screen.getByText("You can knock Dara Blueprint again in 11 min. 1 knock left today.")).toBeTruthy();
});

it("says when the client can knock again instead of Knock", async () => {
  seedKnockMap(knockCard({ ...KNOCKABLE, canKnock: false, reason: "knock_too_soon", nextKnockAt: minutesFromNow(6.2), knocksLeftToday: 2 }));
  await renderScreen(<PrinterStep />);
  await openKnockCard();
  expect(await screen.findByText("You can knock Dara Blueprint again in 7 min. 2 knocks left today.")).toBeTruthy();
  expect(screen.queryByRole("button", { name: /^Knock:/ })).toBeNull();
  expect(screen.getByRole("button", { name: "Order the regular way" })).toBeTruthy();
});

it("shows the limit line when no knocks are left today", async () => {
  seedKnockMap(knockCard({ ...KNOCKABLE, canKnock: false, reason: "knock_daily_limit", nextKnockAt: minutesFromNow(600), knocksLeftToday: 0 }));
  await renderScreen(<PrinterStep />);
  await openKnockCard();
  expect(await screen.findByText("No knocks left today.")).toBeTruthy();
  expect(screen.queryByRole("button", { name: /^Knock:/ })).toBeNull();
  expect(screen.getByRole("button", { name: "Order the regular way" })).toBeTruthy();
});

// Night knocks off (CEO answer Q5): no Knock, and the regular way stays.
it("hides Knock when the shop turned Night knocks off", async () => {
  seedKnockMap(knockCard({ ...KNOCKABLE, canKnock: false, reason: "night_knocks_off" }));
  await renderScreen(<PrinterStep />);
  await openKnockCard();
  expect(await screen.findByText(`Closed today · ${opensWords()}`)).toBeTruthy();
  expect(screen.queryByRole("button", { name: /^Knock:/ })).toBeNull();
  expect(screen.getByRole("button", { name: "Order the regular way" })).toBeTruthy();
});

// gridgo-api#641: `nightKnocksOff` beside a cooldown the reason still reports first.
it("hides Knock and the again-in line when nightKnocksOff rides on a cooldown", async () => {
  seedKnockMap(knockCard({ ...KNOCKABLE, canKnock: false, reason: "knock_too_soon", nightKnocksOff: true, nextKnockAt: minutesFromNow(6), knocksLeftToday: 2 }));
  await renderScreen(<PrinterStep />);
  await openKnockCard();
  expect(await screen.findByText(`Closed today · ${opensWords()}`)).toBeTruthy();
  expect(screen.queryByRole("button", { name: /^Knock:/ })).toBeNull();
  expect(screen.queryByText(/You can knock/)).toBeNull();
  expect(screen.getByRole("button", { name: "Order the regular way" })).toBeTruthy();
});
