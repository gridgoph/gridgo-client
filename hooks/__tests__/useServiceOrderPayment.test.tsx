import { act, renderHook } from "@testing-library/react-native";
import { useServiceOrder } from "@/hooks/useServiceOrder";
import * as api from "@/lib/api";
import { resetServerClock } from "@/lib/serverClock";
import { agreedPayment, canReply, type Deal } from "@/lib/serviceOrder";
import { expressDeal, expressJob, shop, waiting } from "@/test/serviceOrder";

const mockReplace = jest.fn();
jest.mock("expo-router", () => ({ useRouter: () => ({ replace: mockReplace }) }));

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
  mockReplace.mockClear();
});

async function resume(deal: Deal, extra: Partial<api.PlatformSettings> = {}) {
  const call = jest.spyOn(api, "request").mockImplementation(async (path) => {
    if (path.includes("services?")) return { services: [] };
    if (path.endsWith("/checkout")) return { orderId: "order", express: true };
    return { deal, request: { job: expressJob, selection: null } };
  });
  const { result } = await renderHook(() => useServiceOrder("document_publication", {
    newOrderFlow: { enabled: true }, issueWindowHours: 24, serviceFeeRateBps: 100, deliveryFeeBands: [], ...extra,
  }));
  await act(() => result.current.resume(deal.id));
  await act(() => {
    result.current.showSheet(false);
    result.current.go("payment");
  });
  const writes = () => call.mock.calls.filter(([path]) => path.endsWith("/checkout"))
    .map(([, init]) => JSON.parse(String(init?.body)));
  return { result, writes };
}

it("requires the exact preview reviewed on this quote and opens Express Pay for the QR receipt", async () => {
  const { result, writes } = await resume(expressDeal);
  await act(() => result.current.checkout("qr"));
  await act(() => result.current.checkout("qr", "different-preview"));
  expect(writes()).toEqual([]);
  await act(() => result.current.checkout("qr", "current-preview"));
  expect(writes()).toEqual([{
    expectedVersion: 2, payment: { method: "qr" }, looksRight: true, expressConfirmation: "current-preview",
  }]);
  expect(mockReplace).toHaveBeenCalledWith({ pathname: "/express/order/[id]", params: { id: "order", receipt: "1" } });
});

it("expires an open payment on server time without a version change", async () => {
  jest.useFakeTimers();
  resetServerClock(60_000);
  const deal = { ...expressDeal, expiresAt: new Date(Date.now() + 61_000).toISOString() };
  const { result, writes } = await resume(deal);
  expect(result.current.deal?.status).toBe("agreed");
  await act(() => jest.advanceTimersByTimeAsync(1100));
  expect(result.current.deal?.status).toBe("expired");
  expect(agreedPayment(deal)).toBeNull();
  await act(() => result.current.checkout("qr", "current-preview"));
  expect(writes()).toEqual([]);
});

it("rejects expired offers and Admin acceptance without a destination even on a stale tap", () => {
  const offer = { kind: "price" as const, status: "open" as const, id: "offer", totalMinor: 500, readyAt: shop.readyAt };
  const deal = { ...waiting, supplierId: null, events: [offer] };
  expect(canReply(deal, expressJob, "accept", offer.id)).toBe(false);
  const deliver = { ...deal, events: [{ ...offer, deliveryAddress: "Saved place" }] };
  expect(canReply(deliver, expressJob, "accept", offer.id)).toBe(true);
  const ended = { ...deliver, expiresAt: new Date(0).toISOString() };
  expect(canReply(ended, expressJob, "accept", offer.id)).toBe(false);
  expect(canReply(ended, expressJob, "counter", offer.id)).toBe(false);
});
