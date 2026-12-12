import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";

import { PrinterStep } from "@/components/express/PrinterStep";
import * as api from "@/lib/api";
import { invalidate } from "@/lib/live";
import { renderScreen } from "@/test/renderScreen";
import { KNOCKABLE, knockCard, minutesFromNow, openKnockCard, seedKnockMap, waitingKnock } from "@/test/knockFixtures";
import { useExpressKnock } from "@/store/expressKnock";

const mockReplace = jest.fn();
jest.mock("expo-router", () => ({
  useRouter: () => ({ push: jest.fn(), back: jest.fn(), dismissTo: jest.fn(), dismiss: jest.fn(), replace: mockReplace }),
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

// "<shop> can take it" arrives as a notifications hint: one read, then the
// existing accept-first waiting screen for the order GRIDGO opened.
it("reads the knock once on the answer notice and opens the accept-first waiting screen", async () => {
  jest.mocked(api.readExpressKnock).mockResolvedValue({
    knock: waitingKnock({ status: "accepted", orderId: "ord_knock", answeredAt: minutesFromNow(0) }),
    nextKnockAt: minutesFromNow(12),
    knocksLeftToday: 2,
  });
  seedKnockMap(knockCard(), { knock: waitingKnock(), nextKnockAt: minutesFromNow(12.5), knocksLeftToday: 2 });
  await renderScreen(<PrinterStep />);
  await openKnockCard();
  expect(await screen.findByText("Knocked Dara Blueprint")).toBeTruthy();

  await act(async () => invalidate("notifications"));
  await waitFor(() => expect(mockReplace).toHaveBeenCalledWith({ pathname: "/express/order/[id]", params: { id: "ord_knock" } }));
  expect(api.readExpressKnock).toHaveBeenCalledTimes(1);
  expect(api.readExpressKnock).toHaveBeenCalledWith("knk_1");
});

// QA N2: a yes this phone already opened belongs to the job it took. A new
// draft for that shop is offered Knock, never that job's request.
it("does not offer an opened yes's request on a new draft for the same shop", async () => {
  mockReplace.mockClear();
  seedKnockMap(knockCard({ ...KNOCKABLE, canKnock: true, id: "knk_9", status: "accepted", orderId: "ord_done", expiresAt: minutesFromNow(5), knocksLeftToday: 2 }));
  useExpressKnock.setState({ opened: { ord_done: true } });
  await renderScreen(<PrinterStep />);
  await openKnockCard();
  expect(await screen.findByRole("button", { name: "Knock: ask Dara Blueprint to take it. Dara Blueprint gets one alert about your job" })).toBeTruthy();
  expect(screen.queryByText("Dara Blueprint can take it")).toBeNull();
  expect(screen.queryByRole("button", { name: "Open your request" })).toBeNull();
  expect(mockReplace).not.toHaveBeenCalled();
});

// A yes only the map's card carries (a cold start, another phone): the card
// says so and offers the request, and never leaves the map by itself. Last in
// this file: it presses.
it("offers Open your request for a yes the map's card carries", async () => {
  mockReplace.mockClear();
  seedKnockMap(
    knockCard({ ...KNOCKABLE, canKnock: false, reason: "knock_too_soon", id: "knk_9", status: "accepted", orderId: "ord_card", expiresAt: minutesFromNow(5), nextKnockAt: minutesFromNow(5), knocksLeftToday: 2 }),
  );
  await renderScreen(<PrinterStep />);
  await openKnockCard();
  expect(await screen.findByText("Dara Blueprint can take it")).toBeTruthy();
  expect(screen.queryByText("Opening your request…")).toBeNull();
  expect(mockReplace).not.toHaveBeenCalled();

  await fireEvent.press(screen.getByRole("button", { name: "Open your request" }));
  await waitFor(() => expect(mockReplace).toHaveBeenCalledWith({ pathname: "/express/order/[id]", params: { id: "ord_card" } }));
});
