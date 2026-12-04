import { act, renderHook, waitFor } from "@testing-library/react-native";

import { usePrinterLocations } from "@/hooks/usePrinterLocations";
import * as api from "@/lib/api";
import { invalidate } from "@/lib/live";
import { useSession } from "@/store/session";

jest.mock("expo-router", () => ({
  useFocusEffect: (effect: () => void) => jest.requireActual("react").useEffect(effect, [effect]),
}));

it("stops probing an older server for the rest of the Express visit", async () => {
  useSession.setState({ user: { id: "older-server", role: "client" } as api.User });
  const read = jest.spyOn(api, "listExpressPrinterLocations")
    .mockRejectedValue(new api.ApiError(404, { error: "not_found" }));
  try {
    const view = await renderHook(() => usePrinterLocations([], false, "pickup", true));
    expect(read).toHaveBeenCalledTimes(1);
    await act(async () => invalidate("availability"));
    await act(async () => invalidate("*"));
    expect(read).toHaveBeenCalledTimes(1);
    expect(view.result.current).toBeUndefined();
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
    expect(read).toHaveBeenLastCalledWith("plans", null, "pickup");
    await waitFor(() => expect(view.result.current).toEqual([shop]));
    await act(async () => finish([]));
    expect(view.result.current).toEqual([shop]);
    await act(async () => useSession.setState({ user: null }));
    expect(view.result.current).toBeUndefined();
    await view.unmount();
  } finally {
    read.mockRestore();
  }
});
