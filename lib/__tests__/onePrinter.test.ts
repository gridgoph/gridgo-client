import * as api from "@/lib/api";
import { canRequest, earliest, mapBody, pickReason, readyTime, reorder } from "@/lib/onePrinter";
import { submission } from "@/lib/oneRequest";
import { job, shop, waiting } from "@/test/serviceOrder";

const dated = { mode: "dated" as const, date: "2099-01-02" };
const filters = { place: null, verifiedOnly: true, previousRequestId: "prior" };
const printer = { ...shop, selectable: true, selectionToken: "revision", isOpenNow: false };

afterEach(() => jest.restoreAllMocks());

it("requires a live listing token and respects the requested mode for a closed printer", () => {
  expect(canRequest(printer, "dated")).toBe(true);
  expect(canRequest(printer, "now")).toBe(false);
  expect(canRequest({ ...printer, selectionToken: undefined }, "dated")).toBe(false);
  expect(canRequest({ ...printer, selectable: false }, "dated")).toBe(false);
  expect(mapBody(job, dated, filters)).toMatchObject({ ...dated, previousRequestId: "prior", verifiedOnly: true, fileIds: ["art"] });
});

it("uses server dates for fallback and reorders without dropping a priority", () => {
  expect(earliest({ earliestDay: null, earliestSecuredDay: null })).toBeNull();
  expect(earliest({ earliestDay: "2099-01-02", earliestSecuredDay: "2099-01-05" })).toMatch(/rush.*Regular/);
  expect(reorder(["speed","distance","cost","quality"], 3, -1)).toEqual(["quality","speed","distance","cost"]);
});

it("coalesces repeat taps and reads before replaying a lost send with its original key", async () => {
  const call = jest.spyOn(api, "request").mockResolvedValueOnce({ requests: [] }).mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValueOnce({ requests: [] }).mockResolvedValueOnce({ deal: waiting });
  const action = submission(job, dated, filters, printer);
  const first = action.run();
  expect(action.run()).toBe(first);
  await expect(first).rejects.toThrow("offline");
  await action.run();
  expect(call.mock.calls[1]).toEqual(call.mock.calls[3]);
  expect(call.mock.calls[2][1]).toBeUndefined();
  const body = JSON.parse(String(call.mock.calls[1][1]?.body));
  expect(body).toMatchObject({ selectionToken: "revision", previousRequestId: "prior" });
  expect(body.payment).toBeUndefined();
  expect(body.addressId).toBeUndefined();
});

it("opens an active request instead of duplicating it", async () => {
  const call = jest.spyOn(api, "request").mockResolvedValueOnce({ requests: [{ id: "saved" }] })
    .mockResolvedValueOnce({ deal: waiting });
  await submission(job, dated, filters, printer).run();
  expect(call.mock.calls.map(([path]) => path)).toEqual(["/me/one-order-flow/requests","/me/one-order-flow/requests/saved"]);
});

it("keeps GRIDGO’s reasons in order and falls back to the original reason", () => {
  const pick = { supplierId: "a", reason: "Closer to you" };
  expect(pickReason(pick)).toBe("Closer to you");
  expect(pickReason({ ...pick, reasons: ["Makes your date", "nearest verified shop"] }))
    .toBe("Makes your date, nearest verified shop");
  expect(readyTime("2026-12-18T02:00:00Z")).toBe("Fri 10 AM");
});
