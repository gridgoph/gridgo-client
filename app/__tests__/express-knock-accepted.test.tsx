import { act, screen, waitFor } from "@testing-library/react-native";

import { PrinterStep } from "@/components/express/PrinterStep";
import * as api from "@/lib/api";
import { invalidate } from "@/lib/live";
import { renderScreen } from "@/test/renderScreen";
import { knockCard, minutesFromNow, openKnockCard, seedKnockMap, waitingKnock } from "@/test/knockFixtures";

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
