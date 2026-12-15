import * as app from "@/hooks/useAppActive";
import { agreementScope } from "@/lib/serviceOrder";
import { agreeArtworkRights } from "@/test/legalGate";
import { act, renderHook, waitFor } from "@testing-library/react-native";
import { useServiceOrder } from "@/hooks/useServiceOrder";
import * as api from "@/lib/api";
import { agreed, job, service, shop, waiting } from "@/test/serviceOrder";

const mockReplace = jest.fn();
jest.mock("expo-router", () => ({ useRouter: () => ({ replace: mockReplace }) }));
jest.mock("@/lib/expressPlace", () => ({
  defaultPlaceDeps: jest.fn(),
  resolveDefaultPlace: async () => ({ kind: "none" }),
}));

const settings = {
  newOrderFlow: { enabled: true },
  issueWindowHours: 24,
  serviceFeeRateBps: 100,
  deliveryFeeBands: [],
};

it("runs a shop request without a limits server, edits as a new revision, and hands an agreed QR order to order detail", async () => {
  const call = jest.spyOn(api, "request").mockImplementation(async (path, init) => {
    if (path.includes("services?")) return { services: [service] };
    if (path.endsWith("/shops")) return { shops: [shop] };
    if (path.endsWith("/requests")) {
      const body = JSON.parse(String(init?.body));
      return { deal: body.replaces ? { ...waiting, version: 2 } : waiting };
    }
    if (path.endsWith("/reply")) return { deal: { ...agreed, version: 3 } };
    if (path.endsWith("/checkout")) return { orderId: "created", express: false };
    throw new Error(path);
  });
  const { result } = await renderHook(() => useServiceOrder("marketing_collateral", settings));
  await waitFor(() => expect(result.current.services).toEqual([service]));
  await act(() => result.current.pick(service));
  expect(result.current.step).toBe("files");
  await act(() => {
    result.current.change(job);
    result.current.go("preview");
  });
  await waitFor(() => expect(result.current.shops).toEqual([shop]));
  await act(() => result.current.approve(true));
  await act(() => result.current.findShops());
  expect(result.current.step).toBe("map");
  await act(() => result.current.open(shop));
  expect(result.current.selection?.proposal.date).toBe("2099-01-02");
  expect(call.mock.calls.some(([path]) => path.endsWith("/requests"))).toBe(false);
  const target = { target: "shop" as const, supplierId: shop.supplierId, date: "2099-01-02", addressId: null };
  await act(() => {
    result.current.submit(target);
    result.current.submit(target);
  });
  expect(result.current.deal).toEqual(waiting);
  await act(() => result.current.checkout("qr"));
  expect(mockReplace).not.toHaveBeenCalled();
  await act(() => result.current.edit("files"));
  await act(() => result.current.change({ ...job, files: [] }));
  await act(() => result.current.back());
  expect(result.current.job).toBe(job);
  expect(result.current.sheet).toBe(true);
  await act(() => result.current.beginEdit());
  await act(() => result.current.select({ shop, proposal: { date: "2099-01-04", addressId: null } }));
  // Managing saved places hides the sheet. Its delayed onClose must preserve the revision.
  await act(() => result.current.showSheet(false));
  await act(() => result.current.closeSheet());
  expect(result.current.editing).toBe(true);
  expect(result.current.selection?.proposal.date).toBe("2099-01-04");
  await act(() => result.current.open(shop));
  expect(result.current.sheet).toBe(true);
  await act(() => result.current.closeSheet());
  expect(result.current.sheet).toBe(false);
  expect(result.current.editing).toBe(false);
  expect(result.current.selection?.proposal.date).toBe("2099-01-02");
  await act(() => result.current.open(shop));
  await act(() => result.current.beginEdit());
  await act(() => result.current.submit({ ...target, date: "2099-01-04" }));
  expect(result.current.deal?.version).toBe(2);
  expect(call.mock.calls.filter(([path]) => path.endsWith("/requests"))).toHaveLength(2);
  await act(async () => {
    await result.current.reply({ action: "message", text: "Please confirm." });
  });
  agreeArtworkRights(agreementScope(result.current.deal!));
  await act(() => result.current.checkout("qr"));
  expect(mockReplace).toHaveBeenCalledWith({ pathname: "/order/[id]", params: { id: "created" } });
  expect(call.mock.calls.some(([path]) => path.includes("big-order"))).toBe(false);
  call.mockRestore();
});

it.each(["declined", "expired"] as const)(
  "returns a resumed %s request to fresh quotes without replacing the old deal",
  async (status) => {
    const alternative = { ...shop, supplierId: "new" };
    const proposal = { date: "2099-01-02", addressId: null };
    const call = jest.spyOn(api, "request").mockImplementation(async (path) => {
      if (path.includes("services?")) return { services: [service], requests: [{ id: waiting.id, summary: service.name }] };
      if (path.includes("?include=request"))
        return { deal: { ...waiting, status }, request: { job, selection: { shop, proposal } } };
      if (path.endsWith("/shops")) return { shops: [alternative] };
      if (path.endsWith("/requests")) return { deal: { ...waiting, supplierId: alternative.supplierId } };
      throw new Error(path);
    });
    const { result } = await renderHook(() => useServiceOrder("marketing_collateral", settings));
    await waitFor(() => expect(result.current.requests).toHaveLength(1));
    await act(() => result.current.resume(waiting.id));
    expect(result.current.shops).toEqual([shop]);
    await act(() => result.current.closeSheet());
    await act(() => (status === "declined" ? result.current.back() : result.current.edit("preview")));
    expect(result.current.step).toBe("preview");
    expect(result.current.deal).toBeNull();
    expect(result.current.selection).toBeNull();
    expect(result.current.job).toBe(job);
    expect(result.current.shops).toBeNull();
    await waitFor(() => expect(result.current.shops).toEqual([alternative]));
    await act(() => result.current.approve(true));
    await act(() => result.current.findShops());
    await act(() => result.current.open(alternative));
    await act(() => result.current.submit({ target: "shop", supplierId: alternative.supplierId, ...proposal }));
    expect(result.current.deal?.supplierId).toBe(alternative.supplierId);
    expect(JSON.parse(String(call.mock.calls.at(-1)?.[1]?.body))).not.toHaveProperty("replaces");
    call.mockRestore();
  },
);

it("uses a live below-limit result to fetch quotes on the first tap even when the hint is stale", async () => {
  const call = jest.spyOn(api, "request").mockImplementation(async (path) => {
    if (path.includes("services?")) return { services: [service] };
    if (path.endsWith("/big-order-limits"))
      return { limits: [{ serviceId: service.serviceId, bigOrderLimit: { quantity: 50, unit: "pcs" } }] };
    if (path.endsWith("/check")) return { isBigOrder: false, triggers: [] };
    if (path.endsWith("/shops")) return { shops: [shop] };
    throw new Error(path);
  });
  const { result } = await renderHook(() =>
    useServiceOrder("marketing_collateral", { ...settings, bigOrders: { enabled: true } }),
  );
  await waitFor(() => expect(result.current.services).toHaveLength(1));
  await act(() => {
    result.current.change(job);
    result.current.go("preview");
    result.current.approve(true);
  });
  expect(result.current.over).toBe(true);
  await act(() => result.current.findShops());
  expect(result.current.step).toBe("map");
  expect(result.current.over).toBe(false);
  expect(result.current.shops).toEqual([shop]);
  expect(call.mock.calls.filter(([path]) => path.endsWith("/big-order-limits"))).toHaveLength(1);
  call.mockRestore();
});

it("requests the canonical category when opened from a legacy category link", async () => {
  const call = jest.spyOn(api, "request").mockResolvedValue({ services: [] });
  const { result } = await renderHook(() => useServiceOrder("recognition_signage", settings));
  await waitFor(() => expect(result.current.services).toEqual([]));
  expect(call).toHaveBeenCalledWith("/me/order-flow/services?categoryCode=recognition_awards_signage");
  call.mockRestore();
});

it("resumes an alert, waits for confirmed Express expiry, then offers a fresh shop without sending", async () => {
  jest.useFakeTimers();
  const next = { ...shop, supplierId: "next", pickup: "shop" };
  const draft = { ...job, service: { ...service, express: "documents" } };
  const deal = { ...waiting, expiresAt: new Date(Date.now() + 60000).toISOString(), priceMode: "fixed" };
  const selection = { shop, proposal: { date: "2099-01-02", addressId: null } };
  const call = jest.spyOn(api, "request").mockImplementation(async (path) => {
    if (path.includes("services?")) return { services: [] };
    if (path.includes("?include=request")) return { deal, request: { job: draft, selection } };
    if (path.endsWith("/shops")) return { shops: [shop, { ...next, supplierId: "closed", selectable: false }, next] };
    return { deal: Date.now() >= Date.parse(deal.expiresAt) ? { ...deal, status: "expired" } : deal };
  });
  try {
    const { result } = await renderHook(() => useServiceOrder("document_publication", settings, waiting.id));
    expect(result.current.sheet).toBe(true);
    await act(() => jest.advanceTimersByTimeAsync(59000));
    expect(result.current.nextShop).toBeFalsy();
    await act(() => jest.advanceTimersByTimeAsync(1500));
    expect(result.current.nextShop).toEqual(next);
    await act(() => result.current.open(next as typeof shop));
    expect(result.current.selection?.shop).toEqual(next);
    expect(result.current.deal).toBeNull();
    expect(call.mock.calls.some(([path]) => path.endsWith("/requests"))).toBe(false);
  } finally {
    call.mockRestore();
    jest.useRealTimers();
  }
});

it("does not release an Express request while a last-second acceptance is being confirmed", async () => {
  jest.useFakeTimers();
  const draft = { ...job, service: { ...service, express: "documents" } };
  const deal = { ...waiting, expiresAt: new Date(Date.now() + 1000).toISOString(), priceMode: "fixed" };
  const selection = { shop, proposal: { date: "2099-01-02", addressId: null } };
  const call = jest.spyOn(api, "request").mockImplementation(async (path) => {
    if (path.includes("services?")) return { services: [] };
    if (path.includes("?include=request")) return { deal, request: { job: draft, selection } };
    return { deal: Date.now() < Date.parse(deal.expiresAt) + 1000 ? deal : { ...agreed, priceMode: "fixed" } };
  });
  try {
    const { result } = await renderHook(() => useServiceOrder("document_publication", settings, waiting.id));
    await act(() => jest.advanceTimersByTimeAsync(1500));
    await act(() => result.current.edit("preview"));
    expect(result.current.step).toBe("map");
    expect(result.current.checkingAnswer).toBe(true);
    await act(() => jest.advanceTimersByTimeAsync(5000));
    expect(result.current.deal?.status).toBe("agreed");
    expect(result.current.nextShop).toBeFalsy();
  } finally {
    call.mockRestore();
    jest.useRealTimers();
  }
});

it.each(["resume", "deadline"])("checks the Express answer immediately on %s", async (when) => {
  jest.useFakeTimers();
  const active = jest.spyOn(app, "useAppActive").mockReturnValue(true);
  const draft = { ...job, service: { ...service, express: "documents" } };
  const deal = { ...waiting, expiresAt: new Date(Date.now() + 1200).toISOString(), priceMode: "fixed" };
  const selection = { shop, proposal: { date: "2099-01-02", addressId: null } };
  const call = jest.spyOn(api, "request").mockImplementation(async (path) => {
    if (path.includes("services?")) return { services: [] };
    if (path.includes("?include=request")) return { deal, request: { job: draft, selection } };
    return { deal: { ...agreed, priceMode: "fixed" } };
  });
  try {
    const { result, rerender } = await renderHook(() => useServiceOrder("document_publication", settings, waiting.id));
    if (when === "resume") {
      active.mockReturnValue(false);
      await rerender({});
      active.mockReturnValue(true);
      await rerender({});
    } else {
      await act(() => jest.advanceTimersByTimeAsync(1300));
    }
    expect(result.current.deal?.status).toBe("agreed");
  } finally {
    call.mockRestore();
    active.mockRestore();
    jest.useRealTimers();
  }
});
