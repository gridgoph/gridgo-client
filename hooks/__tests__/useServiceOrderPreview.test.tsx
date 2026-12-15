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

async function preparing(express: "documents" | "plans") {
  jest.useFakeTimers();
  const quote = jest.fn(async () => ({ shops: [] as typeof shop[], previewPending: true }));
  jest.spyOn(api, "request").mockImplementation(async (path) =>
    path.endsWith("/shops") ? quote() : { services: [] },
  );
  const hook = await renderHook(() => useServiceOrder("document_publication", {
    newOrderFlow: { enabled: true }, issueWindowHours: 24, serviceFeeRateBps: 100, deliveryFeeBands: [],
  }));
  await act(() => {
    hook.result.current.change({ ...job, service: { ...service, express } });
    hook.result.current.go("preview");
  });
  await act(() => jest.advanceTimersByTimeAsync(350));
  expect(hook.result.current.preparing).toBe(true);
  expect(hook.result.current.shops).toBeNull();
  return { ...hook, quote };
}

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
