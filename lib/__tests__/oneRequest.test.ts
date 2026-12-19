import * as api from "@/lib/api";
import { active, answerAttempt, openPrice, remaining, type Agreement, type Detail } from "@/lib/oneRequest";
import { requestAlertPath, requestPath } from "@/lib/serviceRequests";
import { job, shop, waiting } from "@/test/serviceOrder";

const starts = "2099-01-02T00:00:00Z";
const end = "2099-01-02T00:15:00Z";
const deal: Agreement = {
  ...waiting, status: "discussing", date: "2099-01-03", mode: "dated", rush: true,
  actionBy: "client", acceptStartsAt: starts, acceptBy: end, expiresAt: end,
  events: [{ kind: "price", totalMinor: 29000, id: "offer", status: "open", readyAt: "2099-01-03T04:00:00Z" }],
};
const detail: Detail = { deal, request: { job, shop, date: deal.date } };
afterEach(() => jest.restoreAllMocks());

it("waits until opening, respects Express seconds and never treats the local clock as server expiry", () => {
  expect(remaining(deal, Date.parse(starts) - 1).queued).toBe(true);
  expect(remaining(deal, Date.parse(starts)).label).toBe("15:00");
  expect(remaining({ ...deal, mode: "now", acceptBy: "2099-01-02T00:00:39Z" }, Date.parse(starts)).label).toBe("0:39");
  expect(remaining(deal, Date.parse(end)).elapsed).toBe(true);
  expect(active(deal)).toBe(true);
  expect(active({ ...deal, status: "expired" })).toBe(false);
  expect(remaining({ ...deal, status: "agreed", expiresAt: "2099-01-02T00:20:00Z" }, Date.parse(end)).label).toBe("5:00");
});

it("only offers agreement on the current negotiable proposal", () => {
  expect(openPrice(deal)?.id).toBe("offer");
  expect(openPrice({ ...deal, priceMode: "fixed" })).toBeNull();
  expect(openPrice({ ...deal, actionBy: "supplier" })).toBeNull();
  expect(openPrice({ ...deal, status: "expired" })).toBeNull();
});

it("does not replay a reply once the shop has answered", async () => {
  const call = jest.spyOn(api, "request").mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValueOnce({ ...detail, deal: { ...deal, status: "agreed", version: 5 } });
  const attempt = answerAttempt(detail, { action: "accept", offerId: "offer" });
  await expect(attempt.run()).rejects.toThrow("offline");
  expect((await attempt.run()).deal.status).toBe("agreed");
  expect(call).toHaveBeenCalledTimes(2);
  expect(call.mock.calls[1][1]).toBeUndefined();
});

it("reuses the original cancel key when the server still shows the same request", async () => {
  const call = jest.spyOn(api, "request").mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValueOnce(detail).mockResolvedValueOnce({ deal: { ...deal, status: "cancelled" } });
  const attempt = answerAttempt(detail, { action: "cancel" });
  await expect(attempt.run()).rejects.toThrow("offline");
  expect((await attempt.run()).deal.status).toBe("cancelled");
  expect(call.mock.calls[0]).toEqual(call.mock.calls[2]);
});

it("keeps new and installed requests on their own routes", () => {
  const row = { id: "r", summary: "Print", oneOrderFlow: true };
  expect(requestPath(row)).toContain("one=1");
  expect(requestAlertPath({ type: "order_flow_update", orderFlowRequestId: "r", oneOrderFlow: true })).toBe("/services?one=1&requestId=r");
  expect(requestAlertPath({ type: "order_flow_update", orderFlowRequestId: "r" })).toBe("/services?requestId=r");
});
