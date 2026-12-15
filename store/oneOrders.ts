import { create } from "zustand";
import { persist } from "zustand/middleware";
import { oneOrderOn } from "@/lib/oneOrder";
import { createPersistStorage } from "@/lib/persistStorage";
import { usePlatformSettings } from "@/store/platformSettings";
import { useSession } from "@/store/session";

// The order projection omits its original request. Keep only that association,
// never a quote, address, approval, switch, pickup credential or artwork URL.
type Links = { requests: Record<string, string> };
const useLinks = create<Links>()(persist(() => ({ requests: {} }), {
  name: "gridgo.client.oneOrders.v1", storage: createPersistStorage<Links>(),
}));

export function rememberOrder(order: string, request: string) {
  const owner = useSession.getState().user?.id;
  if (owner) useLinks.setState(s => ({ requests: { ...s.requests, [owner + ":" + order]: request } }));
}

export function reorderRequest(order: string) {
  const owner = useSession.getState().user?.id;
  if (!owner || !oneOrderOn(usePlatformSettings.getState().settings)) return;
  return useLinks.getState().requests[owner + ":" + order];
}

export function useOrderRequest(order: string) {
  const owner = useSession(s => s.user?.id);
  const enabled = usePlatformSettings(s => oneOrderOn(s.settings));
  return useLinks(s => owner && enabled ? s.requests[owner + ":" + order] : undefined);
}
