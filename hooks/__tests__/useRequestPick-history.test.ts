import { act, renderHook, waitFor } from "@testing-library/react-native";

import { useRequestPick } from "@/hooks/useRequestPick";
import * as api from "@/lib/api";
import { acceptFirstOrder, SHOP_A, SHOP_B } from "@/test/acceptFirstFixtures";
import { useExpress } from "@/store/express";

jest.mock("expo-router", () => ({ useRouter: () => ({ replace: jest.fn(), push: jest.fn() }) }));
jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  rerouteExpress: jest.fn(),
  getOrder: jest.fn(),
}));

// 1210N review: Shop A declined on attempt 1, the request moved to Shop B, B timed out.
// Re-picking A from attempt 2 must say A said no, read from attempt 1.
const first = acceptFirstOrder({ id: "order_1", state: "cancelled" }, {
  events: [{ state: "sending", at: "", supplierId: SHOP_A.supplierId }, { state: "declined", at: "", supplierId: SHOP_A.supplierId }],
  request: { requestId: "order_1", attempt: 1, previousOrderId: null, nextOrderId: "order_2", shopInRound: 1, shopsPerRound: 3 },
});
const second = acceptFirstOrder({ id: "order_2", supplierId: SHOP_B.supplierId }, {
  events: [{ state: "sending", at: "", supplierId: SHOP_B.supplierId }, { state: "timed_out", at: "", supplierId: SHOP_B.supplierId }],
  request: { requestId: "order_1", attempt: 2, previousOrderId: "order_1", nextOrderId: null, shopInRound: 2, shopsPerRound: 3 },
});

it("shows the generic line at once, then the earlier attempt's real answer, through the real re-pick handler", async () => {
  useExpress.setState({ rerouteFor: { orderId: "order_2", requestId: "order_1" }, shops: [] });
  jest.mocked(api.rerouteExpress).mockRejectedValue(new api.ApiError(409, { error: "express_shop_already_asked" }));
  let releaseHistory: () => void = () => undefined;
  const historyGate = new Promise<void>((resolve) => (releaseHistory = resolve));
  jest.mocked(api.getOrder).mockImplementation(async (id: string) => {
    await historyGate;
    return id === "order_2" ? second : first;
  });
  const { result } = await renderHook(() => useRequestPick());
  await act(async () => {
    await result.current.send({ ...SHOP_A, quote: { totalMinor: 4350 } } as unknown as api.ExpressShop);
  });
  // Send is released while the history is still loading.
  expect(result.current.busy).toBe(false);
  expect(result.current.error).toBe("That shop already had this request. Pick another one.");
  await act(async () => releaseHistory());
  await waitFor(() => expect(result.current.error).toBe("That shop already said no. Pick another one."));
  expect(api.getOrder).toHaveBeenCalledWith("order_1");
});
