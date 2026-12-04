import { act, renderHook, waitFor } from "@testing-library/react-native";

import { usePrinterLocations } from "@/hooks/usePrinterLocations";
import * as api from "@/lib/api";
import { invalidate } from "@/lib/live";
import { useSession } from "@/store/session";

jest.mock("expo-router", () => ({
  useFocusEffect: (effect: () => void) => jest.requireActual("react").useEffect(effect, [effect]),
}));

it.each([404, 405])("remembers a slow %i across paper and fulfilment changes for this account and visit", async (status) => {
  useSession.setState({ user: { id: "older-server", role: "client" } as api.User });
  let fail!: (error: Error) => void;
  const read = jest.spyOn(api, "listExpressPrinterLocations")
    .mockImplementationOnce(() => new Promise((_, reject) => { fail = reject; }))
    .mockResolvedValue([]);
  try {
    const view = await renderHook(({ plans, fulfilment }: { plans: boolean; fulfilment: api.FulfilmentMode }) =>
      usePrinterLocations([], plans, fulfilment, true), { initialProps: { plans: false, fulfilment: "pickup" } });
    await view.rerender({ plans: true, fulfilment: "pickup" });
    await view.rerender({ plans: true, fulfilment: "delivery" });
    await act(async () => invalidate("availability"));
    expect(read).toHaveBeenCalledTimes(1);
    await act(async () => fail(new api.ApiError(status, { error: "not_found" })));
    await view.rerender({ plans: false, fulfilment: "delivery" });
    await act(async () => invalidate("*"));
    expect(read).toHaveBeenCalledTimes(1);
    expect(view.result.current).toBeUndefined();
    await act(async () => useSession.setState({ user: { id: "another-client", role: "client" } as api.User }));
    expect(read).toHaveBeenCalledTimes(2);
    expect(read).toHaveBeenLastCalledWith("documents", "a4", "delivery");
    await view.unmount();
  } finally {
    read.mockRestore();
  }
});

it("prefetches without a place or files and discards a late directory for the old selection", async () => {
  useSession.setState({ user: { id: "directory-client", role: "client" } as api.User });
  const shop: api.ExpressPrinterLocation = {
    supplierId: "shop", name: "Counter", printerType: "shop", availability: "open",
    barangay: null, location: { lat: 7.07, lng: 125.61, label: "Counter" },
  };
  let finish!: (rows: api.ExpressPrinterLocation[]) => void;
  const read = jest.spyOn(api, "listExpressPrinterLocations")
    .mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }))
    .mockResolvedValueOnce([shop]);
  try {
    const view = await renderHook(({ plans }: { plans: boolean }) => usePrinterLocations([], plans, "pickup", true), {
      initialProps: { plans: false },
    });
    expect(read).toHaveBeenCalledWith("documents", "a4", "pickup");
    await view.rerender({ plans: true });
    await act(async () => invalidate("availability"));
    expect(read).toHaveBeenCalledTimes(1);
    expect(view.result.current).toBeUndefined();
    await act(async () => finish([]));
    await waitFor(() => expect(view.result.current).toEqual([shop]));
    expect(read).toHaveBeenCalledTimes(2);
    expect(read).toHaveBeenLastCalledWith("plans", null, "pickup");
    expect(view.result.current).toEqual([shop]);
    await act(async () => useSession.setState({ user: null }));
    expect(view.result.current).toBeUndefined();
    await view.unmount();
  } finally {
    read.mockRestore();
  }
});
