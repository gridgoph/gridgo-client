import { act, renderHook, waitFor } from "@testing-library/react-native";
import { useServiceOrder } from "@/hooks/useServiceOrder";
import * as api from "@/lib/api";
import { job, service, waiting } from "@/test/serviceOrder";

jest.mock("expo-router", () => ({ useRouter: () => ({}) }));

it("checks equality, offers a way back to preview, then explicitly sends to Admin and reuses the key on retry", async () => {
  const hit = { serviceId: service.serviceId, orderedQuantity: 50, limitQuantity: 50, limitUnit: "pcs" };
  let first = true;
  const call = jest.spyOn(api, "request").mockImplementation(async (path) => {
    if (path.includes("services?")) return { services: [service] };
    if (path.endsWith("/big-order-limits"))
      return { limits: [{ serviceId: service.serviceId, bigOrderLimit: { quantity: 50, unit: "pcs" } }] };
    if (path.endsWith("/check")) return { isBigOrder: true, triggers: [hit] };
    if (path.endsWith("/requests")) {
      if (first) {
        first = false;
        throw new Error("offline");
      }
      return { deal: { ...waiting, supplierId: null } };
    }
    throw new Error(path);
  });
  const { result } = await renderHook(() =>
    useServiceOrder("marketing_collateral", {
      newOrderFlow: { enabled: true },
      bigOrders: { enabled: true },
      issueWindowHours: 24,
      serviceFeeRateBps: 100,
      deliveryFeeBands: [],
    }),
  );
  await waitFor(() => expect(result.current.services).toEqual([service]));
  await act(() => {
    result.current.change(job);
    result.current.go("preview");
    result.current.approve(true);
  });
  await act(() => result.current.findShops());
  expect(result.current.trigger).toEqual(hit);
  expect(result.current.step).toBe("preview");
  await act(() => result.current.setTrigger(null));
  expect(result.current.job).toBe(job);
  expect(call.mock.calls.some(([path]) => path.endsWith("/requests"))).toBe(false);
  const target = { target: "admin" as const, need: "Flyers", date: "2099-01-02" };
  await act(() => result.current.submit(target));
  expect(result.current.error).toBeTruthy();
  expect(result.current.deal).toBeNull();
  await act(() => result.current.submit(target));
  expect(result.current.deal?.supplierId).toBeNull();
  const writes = call.mock.calls.filter(([path]) => path.endsWith("/requests"));
  expect(writes).toHaveLength(2);
  expect(writes[0][1]?.headers).toEqual(writes[1][1]?.headers);
  expect(call.mock.calls.some(([path]) => path.endsWith("/shops"))).toBe(false);
  call.mockRestore();
});
