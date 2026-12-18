import { finishedAtLabel, isPastReady, orderFinish } from "@/lib/orderFinish";
import { readyEarlyLabel } from "@/lib/readyTime";

const AT = "2026-12-18T06:36:00.000Z";

it("formats the finish in Davao time", () => {
  expect(finishedAtLabel(AT)).toMatch(/Fri, Dec 18 · 2:36\sPM/);
});

it("reads the time like the API's tracker: tracker, then Express pickup, check window, timeline", () => {
  expect(orderFinish({ state: "completed", tracker: { steps: [{ key: "delivered", status: "done", at: AT }] } })?.at).toBe(AT);
  expect(orderFinish({ state: "completed", expressOrder: { pickedUpAt: AT } })?.at).toBe(AT);
  expect(orderFinish({ state: "completed", issueWindowOpenedAt: AT })?.at).toBe(AT);
  expect(
    orderFinish({ state: "payout_released", timeline: [{ at: "2026-12-18T01:00:00.000Z", state: "production", note: "" }, { at: AT, state: "delivered", note: "" }] } as never)
      ?.at,
  ).toBe(AT);
  expect(orderFinish({ state: "completed", fulfillmentMode: "delivery" })?.label).toBe("Delivered");
});

it("is null while the order is still on its way", () => {
  for (const state of ["production", "ready_for_dispatch", "out_for_delivery", "awaiting_collection"]) {
    expect(orderFinish({ state })).toBeNull();
    expect(isPastReady({ state })).toBe(false);
  }
});

it("drops Ready early once the order is delivered, completed, paid out or cancelled", () => {
  for (const state of ["delivered", "issue_window_open", "completed", "payout_released", "cancelled"]) {
    expect(readyEarlyLabel({ readyEarly: true, state })).toBeNull();
  }
  expect(readyEarlyLabel({ readyEarly: true, state: "ready_for_dispatch" })).toBe("Ready early");
});

it("falls back when the tracker's time is malformed", () => {
  expect(
    orderFinish({ state: "completed", issueWindowOpenedAt: AT, tracker: { steps: [{ key: "delivered", status: "done", at: "not a time" }] } })?.at,
  ).toBe(AT);
});
