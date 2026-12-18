import { screen } from "@testing-library/react-native";

import { AcceptFirstScreen } from "@/components/express/AcceptFirstScreen";
import type * as api from "@/lib/api";
import { acceptFirstOrder, FIXED_NOW, seedRequest } from "@/test/acceptFirstFixtures";
import { checkedRejection, REASON, releasedRejection, releasedResent } from "@/test/receiptRejectionFixtures";
import { renderScreen } from "@/test/renderScreen";
import { feeSettings, setServiceFeeSwitch } from "@/test/serviceFeeSwitch";
import { replacementRule } from "@/lib/expressReplacement";
import { usePlatformSettings } from "@/store/platformSettings";
import { resetServerClock } from "@/lib/serverClock";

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
  resetServerClock(0, true);
});

it("instant receipt rejected while printing: the reason and the QR receipt form, no cash and no countdown", async () => {
  await renderScreen(screenFor(releasedRejection("production")));
  expect(mockStackOptions).toHaveBeenLastCalledWith({ title: "Send a new receipt" });
  expect(screen.getByText("GRIDGO could not confirm your payment.")).toBeTruthy();
  expect(screen.getByText(`Reason: ${REASON}`)).toBeTruthy();
  expect(screen.getByText("The shop is working on it. Pickup waits until GRIDGO confirms your payment.")).toBeTruthy();
  // A client who already paid fixes the evidence, never pays twice (review finding 1).
  expect(screen.getByText(/^Already paid\? You don't need to pay again/)).toBeTruthy();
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
  expect(screen.getByText("It is ready. Pickup waits until GRIDGO confirms your payment.")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Send new receipt" })).toBeTruthy();
});

it("after the new receipt is sent: being checked, and pickup waits", async () => {
  await renderScreen(screenFor(releasedResent()));
  // The test window's text size is past 1.3, where the header keeps one word (dev-client-layout-20261218).
  expect(mockStackOptions).toHaveBeenLastCalledWith({ title: "Checking" });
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
  expect(screen.getByText(/^Already paid\? You don't need to pay again/)).toBeTruthy();
  expect(screen.getByText("Add your receipt")).toBeTruthy();
  // GRIDGO's own word on what this receipt starts (review finding 5).
  expect(screen.getByText("GRIDGO checks it within 3 min before printing.")).toBeTruthy();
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

it("checked retry is QR only, even when a price change brings cash back as the default (finding 5)", async () => {
  const order = checkedRejection();
  const express = order.expressOrder as api.ExpressOrder;
  const options = express.payment!.options!;
  const repriced = {
    ...order,
    expressOrder: { ...express, payment: { ...express.payment!, options: { ...options, defaultMethod: "cash_at_pickup" as const,
      methods: [{ method: "cash_at_pickup", available: true, reason: null }, { ...options.methods[1], shopStartsOnReceipt: true }] } } },
  } as api.Order;
  await renderScreen(screenFor(repriced));
  expect(screen.getByText("Add your receipt")).toBeTruthy();
  expect(screen.queryByRole("radio", { name: "Cash at pickup" })).toBeNull();
  expect(screen.queryByRole("tab", { name: "Cash at pickup" })).toBeNull();
  expect(screen.queryByText(/at pickup/)).toBeNull();
});

it("released resend with no installment amount checks with GRIDGO instead of guessing (finding 5)", async () => {
  const order = releasedRejection("production");
  await renderScreen(screenFor({ ...order, payments: { initial: { ...order.payments!.initial!, amountMinor: undefined } } } as unknown as api.Order));
  expect(screen.getByText("Checking the amount with GRIDGO…")).toBeTruthy();
  expect(screen.queryByText("Add your receipt")).toBeNull();
  expect(screen.queryByText("₱43.50")).toBeNull();
});

it("released resend asks for the file-change rule like every Pay form (finding 3)", async () => {
  usePlatformSettings.getState().adopt({ ...feeSettings(true), expressFileReplacementEnabled: true, expressFileReplacementAcknowledgementRequired: true } as api.PlatformSettings);
  await renderScreen(screenFor(releasedRejection("production")));
  expect(screen.getByText(replacementRule)).toBeTruthy();
});

it("a late receipt already kept on a checked order is said, with no form and no expiry advice (finding 6)", async () => {
  const order = checkedRejection(-1);
  const express = order.expressOrder as api.ExpressOrder;
  await renderScreen(screenFor({ ...order, state: "cancelled", expressOrder: { ...express, events: [{ state: "payment_expired", at: "x" } as api.ExpressOrder["events"][number]],
    payment: { ...express.payment!, lateReceipt: { at: "x", reason: "expired", status: "ops_review" } } } } as api.Order));
  expect(screen.getByText("GRIDGO is checking the receipt you sent")).toBeTruthy();
  expect(screen.queryByText("Time to send a receipt ran out")).toBeNull();
  expect(screen.queryByText("Add your receipt")).toBeNull();
});

// Confirmation round, finding 5: the checked form has no order-total fallback either.
it("checked retry with no amount from GRIDGO checks it instead of showing the order total", async () => {
  const order = checkedRejection();
  const express = order.expressOrder as api.ExpressOrder;
  const options = { ...express.payment!.options! } as Partial<NonNullable<NonNullable<api.ExpressOrder["payment"]>["options"]>>;
  delete options.amountMinor;
  await renderScreen(screenFor({ ...order, totalMinor: 12200, expressOrder: { ...express, payment: { ...express.payment!, options } } } as unknown as api.Order));
  expect(screen.getByText("Checking the amount with GRIDGO…")).toBeTruthy();
  expect(screen.queryByText("₱122.00")).toBeNull();
  expect(screen.queryByText("Add your receipt")).toBeNull();
});

// Confirmation round, finding 6: a kept receipt outranks Pay even with no usable server clock.
it("a kept receipt on an unswept expired checked order, without GRIDGO's time: reconciliation, never Pay", async () => {
  resetServerClock(0, false);
  const order = checkedRejection(-60);
  const express = order.expressOrder as api.ExpressOrder;
  const initial = order.payments!.initial!;
  await renderScreen(screenFor({ ...order, payments: { initial: { ...initial, rejectedAt: null, rejectionReason: null } },
    expressOrder: { ...express, payment: { ...express.payment!, lateReceipt: { at: "x", reason: "expired", status: "ops_review" } } } } as api.Order));
  expect(screen.getByText("GRIDGO is checking the receipt you sent")).toBeTruthy();
  expect(screen.queryByText("Add your receipt")).toBeNull();
  expect(screen.queryByText(/Nothing was charged/)).toBeNull();
});

it("a cancelled checked attempt with a kept receipt: reconciliation, never the ordinary cancelled screen", async () => {
  const order = checkedRejection();
  const express = order.expressOrder as api.ExpressOrder;
  const initial = order.payments!.initial!;
  await renderScreen(screenFor({ ...order, state: "cancelled", payments: { initial: { ...initial, rejectedAt: null, rejectionReason: null } },
    expressOrder: { ...express, status: "cancelled", payment: { ...express.payment!, options: null, lateReceipt: { at: "x", reason: "cancelled", status: "ops_review" } } } } as api.Order));
  expect(screen.getByText("GRIDGO is checking the receipt you sent")).toBeTruthy();
  expect(screen.queryByText(/Nothing was charged/)).toBeNull();
});

// Confirmation round, finding 1: a closed QR window cannot know whether money moved.
it("the five minutes ran out: never says nothing was charged, and offers Message GRIDGO", async () => {
  const order = acceptFirstOrder({ state: "cancelled" }, { status: "cancelled", events: [{ state: "payment_expired", at: new Date(FIXED_NOW).toISOString() }] as api.ExpressOrder["events"] });
  await renderScreen(screenFor(order));
  expect(screen.getByText("The time to pay ran out. If you already paid, message GRIDGO with your receipt.")).toBeTruthy();
  expect(screen.queryByText(/Nothing was charged/)).toBeNull();
  expect(screen.getByRole("button", { name: "Message GRIDGO" })).toBeTruthy();
});
