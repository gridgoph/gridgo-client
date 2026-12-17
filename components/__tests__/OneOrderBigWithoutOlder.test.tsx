import "react-native-gesture-handler/jestSetup";
import { useEffect } from "react";
import { act, fireEvent, renderHook, screen } from "@testing-library/react-native";

import { OrderStart } from "@/components/oneOrder/Start";
import { BigOrder } from "@/components/orderFlow/BigOrder";
import { useOneRequest } from "@/hooks/useOneRequest";
import { useServiceOrder } from "@/hooks/useServiceOrder";
import * as api from "@/lib/api";
import { agreedRequestsOn, bigOrdersOn } from "@/lib/oneOrder";
import { flowSettings } from "@/test/flowSwitches";
import { renderScreen } from "@/test/renderScreen";
import { job, waiting } from "@/test/serviceOrder";

jest.mock("expo-router", () => ({ Stack: { Screen: () => null }, useRouter: () => ({}), useFocusEffect: () => undefined }));
jest.mock("@/hooks/useAppActive", () => ({ useAppActive: () => false }));
jest.mock("@/hooks/useLiveRefresh", () => ({ useLiveRefresh: () => {} }));
const mockTrigger = { serviceId: job.service.serviceId, serviceName: "Flyers", orderedQuantity: 100, limitQuantity: 50, limitUnit: "pcs", express: null } as api.BigOrderTrigger;
jest.mock("@/components/oneOrder/Preview", () => ({
  ServicePill: () => null,
  Preview: ({ proceed, error }: { proceed: (hit: unknown) => void; error: string }) => {
    const { Text } = jest.requireActual("react-native");
    return <><Text onPress={() => proceed(mockTrigger)}>Continue</Text><Text>{error}</Text></>;
  },
}));
afterEach(() => jest.restoreAllMocks());

it.each([
  [{ one: true, big: true }, true, true],
  [{ older: true, big: true }, true, true],
  [{ one: true }, false, false],
  [{ older: true }, false, true],
  [{ big: true }, false, false],
  [{}, false, false],
])("reads the switches %j", (flows, big, requests) => {
  expect(bigOrdersOn(flowSettings(flows))).toBe(big);
  expect(agreedRequestsOn(flowSettings(flows))).toBe(requests);
});

function Start({ big }: { big: boolean }) {
  const flow = useServiceOrder("marketing_collateral", flowSettings({ one: true, big }), undefined, true);
  return <OrderStart flow={{ ...flow, job, step: "preview" }} start={{ category: "marketing_collateral" }} choose={jest.fn()} focusWhen={false} proceed={jest.fn()} />;
}
it.each([true, false])("offers GRIDGO's review with the older flow off when big orders is %s", async (big) => {
  await renderScreen(<Start big={big} />);
  await fireEvent.press(screen.getByText("Continue"));
  expect(!!screen.queryByText("Let GRIDGO handle it")).toBe(big);
  expect(!!screen.queryByText("This quantity needs GRIDGO review. Try a smaller quantity.")).toBe(!big);
});

function Form() {
  const flow = useServiceOrder("marketing_collateral", flowSettings({ one: true, big: true }), undefined, true);
  const { go } = flow;
  useEffect(() => { go("big"); }, [go]);
  return <BigOrder flow={flow} job={job} initialDate="2099-01-03" />;
}
it("says plainly when GRIDGO can't take the big order, and keeps the form", async () => {
  jest.spyOn(api, "request").mockRejectedValue(new api.ApiError(404, { error: "not_found" }));
  await renderScreen(<Form />);
  await fireEvent.press(screen.getByText("Send to GRIDGO"));
  expect(await screen.findByText("GRIDGO can’t take this big order right now. Return to Preview to lower the quantity.")).toBeTruthy();
  expect(screen.queryByText(/paused/i)).toBeNull();
  expect(screen.getByText("Send to GRIDGO")).toBeTruthy();
});

it("reopens a sent big order without asking the older flow for its services", async () => {
  const read = jest.spyOn(api, "request").mockImplementation(async (path) => {
    if (String(path).includes("/services")) throw new api.ApiError(404, { error: "not_found" });
    return { deal: { ...waiting, supplierId: null }, request: { job, selection: null } };
  });
  const { result } = await renderHook(() => useServiceOrder("marketing_collateral", flowSettings({ one: true, big: true }), waiting.id));
  await act(() => new Promise<void>((done) => setTimeout(done, 30)));
  expect(read.mock.calls.map(([path]) => path).filter((path) => String(path).includes("/services"))).toEqual([]);
  expect(result.current.deal?.id).toBe(waiting.id);
  expect(result.current.error).toBe("");
});

it("stops asking for a request this client can't open", async () => {
  const read = jest.spyOn(api, "request").mockRejectedValue(new api.ApiError(404, { error: "request_not_found" }));
  const { result } = await renderHook(() => useOneRequest("ofr_other"));
  await act(() => result.current.refresh());
  expect(read).toHaveBeenCalled();
  expect(result.current).toMatchObject({ gone: true, error: "" });
});
