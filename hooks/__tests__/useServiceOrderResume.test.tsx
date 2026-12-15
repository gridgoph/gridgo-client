import { agreementScope } from "@/lib/serviceOrder";
import { agreeArtworkRights } from "@/test/legalGate";
import { act, renderHook, waitFor } from "@testing-library/react-native";
import * as api from "@/lib/api";
import { useServiceOrder } from "@/hooks/useServiceOrder";
import { agreed, job } from "@/test/serviceOrder";

jest.mock("expo-router", () => ({ useRouter: () => ({}) }));

it("restores an Admin quote from the category after leaving, without resubmitting artwork", async () => {
  const call = jest
    .spyOn(api, "request")
    .mockResolvedValueOnce({
      services: [],
      requests: [{ id: "request", summary: "Flyers" }],
    })
    .mockResolvedValueOnce({ request: { job, selection: null }, deal: { ...agreed, supplierId: null } });
  const { result } = await renderHook(() =>
    useServiceOrder("marketing_collateral", {
      newOrderFlow: { enabled: true },
      issueWindowHours: 24,
      serviceFeeRateBps: 100,
      deliveryFeeBands: [],
    }),
  );
  await waitFor(() => expect(result.current.requests).toHaveLength(1));
  await act(() => result.current.resume("request"));
  expect(result.current.sheet).toBe(true);
  expect(result.current.deal?.status).toBe("agreed");
  expect(call).toHaveBeenLastCalledWith("/me/order-flow/requests/request?include=request");
  call.mockRestore();
});

it("returns a stale checkout to the updated discussion without ordering again", async () => {
  const deal = { ...agreed, supplierId: null };
  const call = jest
    .spyOn(api, "request")
    .mockResolvedValueOnce({ services: [], requests: [{ id: deal.id, summary: "Flyers" }] })
    .mockResolvedValueOnce({ request: { job, selection: null }, deal })
    .mockRejectedValueOnce(new api.ApiError(409, {}))
    .mockResolvedValueOnce({ deal: { ...deal, version: 3, status: "discussing", payment: undefined } });
  const { result } = await renderHook(() =>
    useServiceOrder("marketing_collateral", {
      newOrderFlow: { enabled: true },
      issueWindowHours: 24,
      serviceFeeRateBps: 100,
      deliveryFeeBands: [],
    }),
  );
  await waitFor(() => expect(result.current.requests).toHaveLength(1));
  await act(() => result.current.resume(deal.id));
  await act(() => {
    result.current.showSheet(false);
    result.current.go("payment");
  });
  agreeArtworkRights(agreementScope(deal));
  await act(() => result.current.checkout("qr"));
  expect(result.current.step).toBe("map");
  expect(result.current.sheet).toBe(true);
  expect(result.current.deal?.version).toBe(3);
  expect(result.current.deal?.payment).toBeUndefined();
  await act(() => result.current.checkout("qr"));
  expect(call.mock.calls.filter(([path]) => path.endsWith("/checkout"))).toHaveLength(1);
  call.mockRestore();
});
