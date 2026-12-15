import * as app from "@/hooks/useAppActive";
import { act, renderHook } from "@testing-library/react-native";
import { useServiceOrder } from "@/hooks/useServiceOrder";
import * as api from "@/lib/api";
import { PREVIEW_POLL_LIMIT, PREVIEW_POLL_MS, PREVIEW_STALLED } from "@/store/express";
import { job, service, shop } from "@/test/serviceOrder";

jest.mock("expo-router", () => ({ useRouter: () => ({}) }));
jest.mock("@/lib/expressPlace", () => ({
  defaultPlaceDeps: jest.fn(),
  resolveDefaultPlace: async () => ({ kind: "none" }),
}));

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

async function preparing(express: "documents" | "plans", raisedLimit = false) {
  jest.useFakeTimers();
  const quote = jest.fn(async () => ({ shops: [] as typeof shop[], previewPending: true }));
  const call = jest.spyOn(api, "request").mockImplementation(async (path) => {
    if (path.endsWith("/big-order-limits"))
      return { limits: [{ serviceId: service.serviceId, bigOrderLimit: { quantity: 50, unit: "pcs" } }] };
    if (path.endsWith("/check")) return { isBigOrder: false, triggers: [] };
    return path.endsWith("/shops") ? quote() : { services: [] };
  });
  const hook = await renderHook(() => useServiceOrder("document_publication", {
    newOrderFlow: { enabled: true }, issueWindowHours: 24, serviceFeeRateBps: 100, deliveryFeeBands: [],
    bigOrders: { enabled: raisedLimit },
  }));
  await act(() => {
    hook.result.current.change({ ...job, service: { ...service, express } });
    hook.result.current.go("preview");
    hook.result.current.approve(true);
  });
  if (raisedLimit) {
    expect(hook.result.current.over).toBe(true);
    await act(() => hook.result.current.findShops());
  }
  await act(() => jest.advanceTimersByTimeAsync(350));
  expect(hook.result.current.preparing).toBe(true);
  expect(hook.result.current.shops).toBeNull();
  return { ...hook, quote, call };
}

it("lets Back cancel page preparation after a raised limit", async () => {
  const { result, quote } = await preparing("plans", true);
  const count = quote.mock.calls.length;
  await act(() => result.current.back());
  expect(result.current.step).toBe("files");
  await act(() => jest.advanceTimersByTimeAsync(PREVIEW_POLL_MS * 2));
  expect(quote).toHaveBeenCalledTimes(count);
});

it.each([false, true])("cancels the old poll when the draft changes (raised limit %s)", async (raised) => {
  const { result, quote, call } = await preparing("documents", raised);
  const previous = call.mock.calls.at(-1)![1]!.signal;
  const count = quote.mock.calls.length;
  quote.mockResolvedValue({ shops: [shop], previewPending: false });
  await act(() => result.current.change({ ...result.current.job!, quantity: 100 }));
  expect(previous?.aborted).toBe(true);
  expect(result.current.approved).toBe(false);
  expect(result.current.shops).toBeNull();
  await act(() => jest.advanceTimersByTimeAsync(PREVIEW_POLL_MS * 2));
  expect(quote).toHaveBeenCalledTimes(count + 1);
  expect(JSON.parse(String(call.mock.calls.at(-1)![1]?.body)).quantity).toBe(100);
  expect(result.current.shops).toEqual([shop]);
});

it.each(["plans", "documents"] as const)("waits for %s pages before showing prices", async (express) => {
  const { result, quote } = await preparing(express);
  quote.mockResolvedValue({ shops: [shop], previewPending: false });
  await act(() => jest.advanceTimersByTimeAsync(PREVIEW_POLL_MS * 2));
  expect(result.current.shops).toEqual([shop]);
  expect(result.current.preparing).toBe(false);
  expect(quote).toHaveBeenCalledTimes(2);
});

it("stops when Preview closes", async () => {
  const { result, quote } = await preparing("plans");
  await act(() => result.current.back());
  await act(() => jest.advanceTimersByTimeAsync(PREVIEW_POLL_MS * 2));
  expect(quote).toHaveBeenCalledTimes(1);
});

it("stops after the Express limit and lets the client retry the same file", async () => {
  const { result, quote } = await preparing("documents");
  await act(() => jest.advanceTimersByTimeAsync(PREVIEW_POLL_MS * (PREVIEW_POLL_LIMIT + 1)));
  expect(quote).toHaveBeenCalledTimes(PREVIEW_POLL_LIMIT);
  expect(result.current.error).toBe(PREVIEW_STALLED);
  expect(result.current.preparing).toBe(false);
  quote.mockResolvedValue({ shops: [shop], previewPending: false });
  await act(() => result.current.retry());
  await act(() => jest.advanceTimersByTimeAsync(350));
  expect(result.current.shops).toEqual([shop]);
  expect(result.current.error).toBe("");
});

it("releases the pending raised-limit preview on background so the client can retry", async () => {
  const active = jest.spyOn(app, "useAppActive").mockReturnValue(true);
  const { result, rerender } = await preparing("plans", true);
  active.mockReturnValue(false);
  await rerender({});
  await act(() => jest.advanceTimersByTimeAsync(PREVIEW_POLL_MS));
  active.mockReturnValue(true);
  await rerender({});
  expect(result.current.preparing).toBe(false);
  expect(result.current.over).toBe(true);
  expect(result.current.busy).toBe(false);
});
