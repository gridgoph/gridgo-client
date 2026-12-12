import { act, fireEvent, screen } from "@testing-library/react-native";

import { PrinterStep } from "@/components/express/PrinterStep";
import * as api from "@/lib/api";
import { useExpress } from "@/store/express";
import { renderScreen } from "@/test/renderScreen";
import { KNOCKABLE, knockCard, minutesFromNow, openKnockCard, seedKnockMap, waitingKnock } from "@/test/knockFixtures";
import { printerCard, printersRead } from "@/test/whoPrintsFixtures";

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

// Review F1: the knock reached GRIDGO but its answer was lost. The map read
// again carries the waiting knock (S7), so the card shows it, and the draft
// it points at is kept.
it("shows the waiting box when a timed-out knock was made, and keeps its draft", async () => {
  jest.mocked(api.createExpressDraft).mockResolvedValue({ cartId: "cart_lost" } as api.ExpressDraft);
  jest.mocked(api.createExpressKnock).mockRejectedValue(Object.assign(new Error("GRIDGO could not be reached"), { name: "TimeoutError" }));
  // The card's knock is read once (review F4), which brings its start time.
  jest.mocked(api.readExpressKnock).mockResolvedValue({
    knock: waitingKnock({ id: "knk_lost", createdAt: minutesFromNow(-0.5), expiresAt: minutesFromNow(14.5) }),
    nextKnockAt: minutesFromNow(14.5),
    knocksLeftToday: 2,
  });
  seedKnockMap();
  const waitingCard = knockCard({
    ...KNOCKABLE,
    canKnock: false,
    reason: "knock_too_soon",
    id: "knk_lost",
    status: "waiting",
    expiresAt: minutesFromNow(14.5),
    nextKnockAt: minutesFromNow(14.5),
    knocksLeftToday: 2,
  });
  const open = printerCard({ supplierId: "near", name: "Near Print", distanceMeters: 400 });
  useExpress.setState({
    loadPrinters: jest.fn(async () => {
      useExpress.setState({ printers: printersRead([open, waitingCard]) });
    }),
  });
  await renderScreen(<PrinterStep />);
  await openKnockCard();
  await act(async () => {
    fireEvent.press(await screen.findByRole("button", { name: /^Knock:/ }));
  });
  expect(await screen.findByText("Knocked Dara Blueprint")).toBeTruthy();
  expect(await screen.findByText("Waiting 1 of 15 min")).toBeTruthy();
  expect(api.readExpressKnock).toHaveBeenCalledWith("knk_lost");
  expect(api.discardExpressDraft).not.toHaveBeenCalled();
});
