import { fireEvent, screen, waitFor } from "@testing-library/react-native";

import { PrinterStep } from "@/components/express/PrinterStep";
import * as api from "@/lib/api";
import { renderScreen } from "@/test/renderScreen";
import { knockCard, minutesFromNow, openKnockCard, seedKnockMap, waitingKnock } from "@/test/knockFixtures";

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

// CEO answer Q8.
it("says the shop can't take it today, with Try another shop and Order the regular way", async () => {
  seedKnockMap(knockCard(), { knock: waitingKnock({ status: "declined" }), nextKnockAt: minutesFromNow(10), knocksLeftToday: 2 });
  await renderScreen(<PrinterStep />);
  await openKnockCard();
  expect(await screen.findByText("Dara Blueprint can't take it today")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Try another shop" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Order the regular way" })).toBeTruthy();
});

// CEO answer Q11: the wait ran out on the phone clock, with no read needed.
it("says the shop didn't answer in time once the wait has passed", async () => {
  seedKnockMap(knockCard(), { knock: waitingKnock({ createdAt: minutesFromNow(-16), expiresAt: minutesFromNow(-1) }), nextKnockAt: minutesFromNow(-1), knocksLeftToday: 2 });
  await renderScreen(<PrinterStep />);
  await openKnockCard();
  expect(await screen.findByText("Dara Blueprint didn't answer in time")).toBeTruthy();
  expect(screen.getByText("Try another shop or order the regular way. Nothing was charged.")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Try another shop" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Order the regular way" })).toBeTruthy();
  expect(api.readExpressKnock).not.toHaveBeenCalled();
});

it("closes the card on Try another shop, back to the map", async () => {
  seedKnockMap(knockCard(), { knock: waitingKnock(), nextKnockAt: minutesFromNow(12.5), knocksLeftToday: 2 });
  await renderScreen(<PrinterStep />);
  await openKnockCard();
  await fireEvent.press(await screen.findByRole("button", { name: "Try another shop" }));
  await waitFor(() => expect(screen.queryByText("Knocked Dara Blueprint")).toBeNull());
});
