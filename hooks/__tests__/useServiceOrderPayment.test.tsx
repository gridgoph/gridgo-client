import { useApproval } from "@/store/approval";
import { useArtworkRights } from "@/store/artworkRights";
import { usePlatformSettings } from "@/store/platformSettings";
import { useSession } from "@/store/session";
import * as upload from "@/lib/signatureUpload";
import { agreeArtworkRights } from "@/test/legalGate";
import { act, renderHook } from "@testing-library/react-native";
import { useServiceOrder } from "@/hooks/useServiceOrder";
import * as api from "@/lib/api";
import { resetServerClock } from "@/lib/serverClock";
import { agreedPayment, agreementScope, canReply, type Deal } from "@/lib/serviceOrder";
import { agreed, expressDeal, expressJob, job, shop, waiting } from "@/test/serviceOrder";

const mockReplace = jest.fn();
jest.mock("expo-router", () => ({ useRouter: () => ({ replace: mockReplace }) }));

afterEach(() => {
  useApproval.setState({ drafts: {}, uploaded: {} });
  useArtworkRights.setState({ agreed: {} });
  useSession.setState({ user: null });
  jest.useRealTimers();
  jest.restoreAllMocks();
  mockReplace.mockClear();
});

async function resume(deal: Deal, extra: Partial<api.PlatformSettings> = {}, category = "document_publication") {
  const express = category === "document_publication";
  const call = jest.spyOn(api, "request").mockImplementation(async (path) => {
    if (path.includes("services?")) return { services: [] };
    if (path.endsWith("/checkout")) return { orderId: "order", express };
    return { deal, request: { job: express ? expressJob : job, selection: null } };
  });
  const { result } = await renderHook(() => useServiceOrder(category, {
    newOrderFlow: { enabled: true }, issueWindowHours: 24, serviceFeeRateBps: 100, deliveryFeeBands: [], ...extra,
  }));
  await act(() => result.current.resume(deal.id));
  await act(() => {
    result.current.showSheet(false);
    result.current.go("payment");
  });
  const writes = () => call.mock.calls.filter(([path]) => path.endsWith("/checkout"))
    .map(([, init]) => JSON.parse(String(init?.body)));
  return { result, writes, call };
}

it.each([
  ["approval_proof_required", /needs your approval/, true],
  ["express_file_replacement_acknowledgement_required", /changing your file/, true],
  ["file_not_ready", /still being saved/, false],
  ["cash_client_barred", /Cash is unavailable/, false],
] as const)("keeps Payment and its evidence on %s", async (code, message, refresh) => {
  const drawn = code === "file_not_ready" || code === "cash_client_barred";
  const deal = drawn
    ? { ...agreed, supplierId: null, payment: { ...agreed.payment!, pickup: null, deliveryAddress: "Lobby" } }
    : expressDeal;
  useSession.setState({ user: { role: "client", accountType: "individual" } as api.User });
  const { result, call, writes } = await resume(deal, {
    approvalProofRequired: drawn,
    cash: { enabled: true, limitMinor: 150000 },
  }, drawn ? "event_merchandise" : "document_publication");
  const scope = agreementScope(deal);
  agreeArtworkRights(scope);
  const signature = { width: 200, height: 120, strokes: [[{ x: 5, y: 5 }, { x: 180, y: 100 }]] };
  if (drawn) {
    jest.spyOn(upload, "uploadSignature").mockResolvedValue("ink");
    useApproval.getState().sign(scope, scope, signature);
  }
  const load = jest.spyOn(usePlatformSettings.getState(), "load").mockResolvedValue(null);
  call.mockRejectedValueOnce(new api.ApiError(409, { error: code }));
  await act(() => result.current.checkout("cash", "current-preview"));
  expect(writes()).toHaveLength(1);
  expect(result.current.step).toBe("payment");
  expect(result.current.error).toMatch(message);
  expect(result.current.deal).toBe(deal);
  expect(useArtworkRights.getState().agreed[scope]).toBe(true);
  if (drawn) expect(useApproval.getState().drafts[scope].signature).toEqual(signature);
  if (refresh) expect(load).toHaveBeenCalledWith({ refresh: true });
  else expect(load).not.toHaveBeenCalled();
});

it.each([
  ["poll", "document_publication", "/express/order/[id]"],
  ["conflict", "marketing_collateral", "/order/[id]"],
])("opens the created order on a %s without checking out again", async (source, category, pathname) => {
  jest.useFakeTimers();
  const deal = source === "poll" ? expressDeal : { ...agreed, supplierId: null };
  const { result, call, writes } = await resume(deal, {}, category);
  agreeArtworkRights(agreementScope(deal));
  call.mockRejectedValueOnce(source === "poll" ? new Error("offline") : new api.ApiError(409, { error: "request_version_conflict" }))
    .mockResolvedValueOnce({ deal: { ...deal, version: 3, readyAt: null, agreedMinor: null, payment: undefined, orderId: "created" } });
  const pay = () => act(() => result.current.checkout("qr", "current-preview"));
  await pay();
  if (source === "poll") await act(() => jest.advanceTimersByTimeAsync(5000));
  expect(mockReplace).toHaveBeenCalledWith({ pathname, params: { id: "created" } });
  await pay();
  await act(() => jest.advanceTimersByTimeAsync(5000));
  expect(writes()).toHaveLength(1);
  expect(mockReplace).toHaveBeenCalledTimes(1);
});

it("requires the exact preview reviewed on this quote and opens Express Pay for the QR receipt", async () => {
  const { result, writes } = await resume(expressDeal);
  agreeArtworkRights(agreementScope(expressDeal));
  await act(() => result.current.checkout("qr"));
  await act(() => result.current.checkout("qr", "different-preview"));
  expect(writes()).toEqual([]);
  await act(() => result.current.checkout("qr", "current-preview"));
  expect(writes()).toMatchObject([{
    expectedVersion: 2, payment: { method: "qr" }, looksRight: true, expressConfirmation: "current-preview",
    legalConsentVersion: 1, artworkRights: { accepted: true, versionIds: ["acceptable-use-1"] },
  }]);
  expect(writes()[0]).not.toHaveProperty("approval");
  expect(writes()[0]).not.toHaveProperty("fileReplacementAcknowledged");
  expect(mockReplace).toHaveBeenCalledWith({ pathname: "/express/order/[id]", params: { id: "order", receipt: "1" } });
});

it("expires an open payment on server time without a version change", async () => {
  jest.useFakeTimers();
  resetServerClock(60_000);
  const deal = { ...expressDeal, expiresAt: new Date(Date.now() + 61_000).toISOString() };
  const { result, writes } = await resume(deal);
  agreeArtworkRights(agreementScope(deal));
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

const replacement = {
  expressFileReplacementEnabled: true,
  expressFileReplacementAcknowledgementRequired: true,
};

it("requires artwork consent, replacement acknowledgement and current proof for a counter order", async () => {
  const { result, writes } = await resume(expressDeal, { ...replacement, approvalProofRequired: true });
  const scope = agreementScope(expressDeal);
  const pay = (ack = true) => act(() => result.current.checkout("cash", "current-preview", ack));
  useApproval.getState().approve(scope, scope);
  await pay();
  agreeArtworkRights(scope);
  await pay(false);
  useApproval.getState().approve(scope, "previous");
  await pay();
  expect(writes()).toEqual([]);
  useApproval.getState().approve(scope, scope);
  await pay();
  expect(writes()).toMatchObject([{
    payment: { method: "cash" }, fileReplacementAcknowledged: true, looksRight: true,
    approval: { accepted: true, method: "one_tap", device: { id: expect.any(String) } },
  }]);
  expect(mockReplace).toHaveBeenCalledWith({ pathname: "/express/order/[id]", params: { id: "order" } });
});

it("never sends a replacement acknowledgement when not required", async () => {
  const { result, writes } = await resume(expressDeal);
  agreeArtworkRights(agreementScope(expressDeal));
  await act(() => result.current.checkout("cash", "current-preview"));
  expect(writes()).toHaveLength(1);
  expect(writes()[0]).not.toHaveProperty("fileReplacementAcknowledged");
});

it.each([
  { methods: ["qr" as const] },
  { pickup: null, deliveryAddress: "Saved place" },
  { expressConfirmation: undefined },
])("blocks Express cash when not offered for the counter %j", async (change) => {
  const { result, writes } = await resume({ ...expressDeal, payment: { ...expressDeal.payment!, ...change } });
  agreeArtworkRights(agreementScope(expressDeal));
  await act(() => result.current.checkout("cash", "current-preview", true));
  expect(writes()).toEqual([]);
});

it("requires a signature for custom merchandise and sends the uploaded proof without Express fields", async () => {
  const deal = { ...agreed, supplierId: null };
  const { result, writes } = await resume(deal, { approvalProofRequired: true }, "event_merchandise");
  const scope = agreementScope(deal);
  agreeArtworkRights(scope);
  useApproval.getState().approve(scope, scope);
  await act(() => result.current.checkout("qr"));
  expect(writes()).toEqual([]);
  jest.spyOn(upload, "uploadSignature").mockResolvedValue("ink");
  useApproval.getState().sign(scope, scope, {
    width: 200, height: 120, strokes: [[{ x: 5, y: 5 }, { x: 180, y: 100 }]],
  });
  await act(() => result.current.checkout("qr"));
  expect(writes()).toMatchObject([{
    approval: { accepted: true, method: "drawn", signatureFileId: "ink" }, payment: { method: "qr" },
  }]);
  expect(writes()[0]).not.toHaveProperty("expressConfirmation");
  expect(writes()[0]).not.toHaveProperty("looksRight");
});

it.each(["poll", "checkout"])("stops payment on a switched-off %s response", async (source) => {
  jest.useFakeTimers();
  const { result, call, writes } = await resume(expressDeal);
  agreeArtworkRights(agreementScope(expressDeal));
  call.mockRejectedValueOnce(new api.ApiError(404, { error: "not_found" }));
  if (source === "poll") await act(() => jest.advanceTimersByTimeAsync(5000));
  else await act(() => result.current.checkout("qr", "current-preview"));
  expect(result.current.paused).toBe(true);
  await act(() => result.current.checkout("qr", "current-preview"));
  expect(writes()).toHaveLength(source === "poll" ? 0 : 1);
});
