import { screen } from "@testing-library/react-native";

import { AcceptFirstScreen } from "@/components/express/AcceptFirstScreen";
import type * as api from "@/lib/api";
import { FIXED_NOW, seedRequest } from "@/test/acceptFirstFixtures";
import { checkedRejection, REASON, releasedRejection, releasedResent } from "@/test/receiptRejectionFixtures";
import { renderScreen } from "@/test/renderScreen";
import { setServiceFeeSwitch } from "@/test/serviceFeeSwitch";

const mockStackOptions = jest.fn();
jest.mock("expo-router", () => ({
  Stack: { Screen: ({ options }: { options: unknown }) => mockStackOptions(options) ?? null },
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), dismissTo: jest.fn() }),
}));

// gridgo-api#573: after Operations rejects an Express receipt. No presses here.

const screenFor = (order: api.Order) => (
  <AcceptFirstScreen order={order} previous={null} now={FIXED_NOW} onResult={jest.fn()} onShowOrder={jest.fn()} />
);

beforeEach(() => {
  seedRequest();
  setServiceFeeSwitch(true);
  mockStackOptions.mockClear();
});

it("instant receipt rejected while printing: the reason and the QR receipt form, no cash and no countdown", async () => {
  await renderScreen(screenFor(releasedRejection("production")));
  expect(mockStackOptions).toHaveBeenLastCalledWith({ title: "Send a new receipt" });
  expect(screen.getByText("GRIDGO could not confirm your payment.")).toBeTruthy();
  expect(screen.getByText(`Reason: ${REASON}`)).toBeTruthy();
  expect(screen.getByText(/The shop keeps printing/)).toBeTruthy();
  // The same form as the Pay panel: GRIDGO's QR and the server's own amount.
  expect(screen.getByLabelText("GRIDGO payment QR")).toBeTruthy();
  expect(screen.getByText("₱43.50")).toBeTruthy();
  expect(screen.getByText("Add your receipt")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Send new receipt" }).props.accessibilityState).toMatchObject({ disabled: true });
  expect(screen.queryByText(/Cash/)).toBeNull();
  expect(screen.queryByText(/within/)).toBeNull();
});

it("ready for pickup still takes the new receipt: handover waits for it", async () => {
  await renderScreen(screenFor(releasedRejection("awaiting_collection")));
  expect(screen.getByText(/You can pick it up once GRIDGO confirms your payment/)).toBeTruthy();
  expect(screen.getByRole("button", { name: "Send new receipt" })).toBeTruthy();
});

it("after the new receipt is sent: being checked, and pickup waits", async () => {
  await renderScreen(screenFor(releasedResent()));
  expect(mockStackOptions).toHaveBeenLastCalledWith({ title: "Checking payment" });
  expect(screen.getByText("GRIDGO is checking your new receipt")).toBeTruthy();
  expect(screen.getByText("Pickup waits until it is confirmed.")).toBeTruthy();
  expect(screen.getByLabelText("New receipt sent · Ref 1234567890, done")).toBeTruthy();
  expect(screen.queryByRole("button", { name: /Send/ })).toBeNull();
});

it("the order closed before a new receipt: says so and who sorts it out, with no form", async () => {
  await renderScreen(screenFor(releasedRejection("completed")));
  expect(screen.getByText("Payment not confirmed")).toBeTruthy();
  expect(screen.getByText(/no longer takes a new receipt here/)).toBeTruthy();
  expect(screen.getByText(`Reason: ${REASON}`)).toBeTruthy();
  expect(screen.getByRole("button", { name: "Message GRIDGO" })).toBeTruthy();
  expect(screen.queryByText("Add your receipt")).toBeNull();
});

it("checked receipt rejected: the Pay panel says why, with the time left to send a new one", async () => {
  await renderScreen(screenFor(checkedRejection()));
  expect(mockStackOptions).toHaveBeenLastCalledWith({ title: "Send a new receipt" });
  expect(screen.getAllByText("Send a new receipt").length).toBeGreaterThan(0);
  expect(screen.getByText(`Reason: ${REASON}`)).toBeTruthy();
  expect(screen.getByText(/^Send within/)).toBeTruthy();
  expect(screen.getByText("Add your receipt")).toBeTruthy();
  // Cash would release the shop, so GRIDGO offers QR only.
  expect(screen.queryByRole("tab", { name: "Cash at pickup" })).toBeNull();
});

it("checked receipt, window passed: says so and never that nothing was charged", async () => {
  await renderScreen(screenFor(checkedRejection(-1)));
  expect(screen.getByText("Time to send a receipt ran out")).toBeTruthy();
  expect(screen.queryByText(/Nothing was charged/)).toBeNull();
  expect(screen.getByRole("button", { name: "Message GRIDGO" })).toBeTruthy();
  expect(screen.queryByText("Add your receipt")).toBeNull();
});
