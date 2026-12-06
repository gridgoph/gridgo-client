import type { Notification } from "@/lib/api";
import { groupInbox, partitionInbox, presentNotification } from "@/lib/notificationPresentation";

// Finding N1: the rows gridgo-api wrote on an isolated rig when the shop
// cancelled an Express order whose QR receipt was still with GRIDGO. The
// survey row lands 26 ms after the shop's cancel and used to lead the card.
function row(overrides: Partial<Notification>): Notification {
  return { id: "n", userId: "client", orderId: "order_1", read: false, orderState: "payment_authorized", ...overrides } as Notification;
}
const receipt = row({ id: "r", type: "order_receipt_ready", title: "Your receipt is ready", body: "Open the receipt to see printing, delivery and your payment reference.", at: "2026-12-06T16:49:23.090Z" });
const accepted = row({ id: "a", type: "express_order", title: "Express order update", body: "Your Express order is accepted.", at: "2026-12-06T16:49:25.443Z" });
const cancelled = row({ id: "c", type: "shop_recovery", title: "Order fulfilment update", body: "The original shop could not fulfil your order. No replacement is available. You can choose a full refund.", at: "2026-12-06T16:49:26.018Z" });
const survey = row({ id: "s", type: "order_survey_available", title: "How did your order go?", body: "Share your experience in a short optional survey. Open this order to answer within 7 days.", at: "2026-12-06T16:49:26.044Z" });

it("leads the job's card with the shop's cancel, not the survey written after it", () => {
  const [group] = groupInbox([survey, cancelled, accepted, receipt]);
  expect(group.latest.id).toBe("c");
  expect(group.items.map((item) => item.id)).toEqual(["c", "s", "a", "r"]);
  expect(presentNotification(group.latest, { jobRows: group.items }).title).toBe("Your shop could not take this order");
  // And the card asks for the client's choice.
  expect(partitionInbox([survey, cancelled, accepted, receipt]).needYou.map((item) => item.latest.id)).toEqual(["c"]);
});

it("lets the survey lead again once a new shop carried the order on", () => {
  const carriedOn = row({ id: "c2", type: "shop_recovery", body: "The client accepted a replacement match.", at: "2026-12-06T17:00:00.000Z" });
  const later = { ...survey, id: "s2", at: "2026-12-07T17:00:00.000Z" };
  expect(groupInbox([later, carriedOn, cancelled, accepted]).map((group) => group.latest.id)).toEqual(["s2"]);
});

it("leaves a survey on a job without a shop cancel where it is", () => {
  expect(groupInbox([survey, accepted, receipt])[0].latest.id).toBe("s");
});
