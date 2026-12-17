import { oneOrderOn } from "@/lib/oneOrder";
import { useOrderLinks } from "@/store/oneOrderLinks";
import { usePlatformSettings } from "@/store/platformSettings";
import { useSession } from "@/store/session";

export function rememberOrder(order: string, request: string) {
  const owner = useSession.getState().user?.id;
  if (owner) useOrderLinks.getState().add(owner + ":" + order, request);
}

export function reorderRequest(order: string) {
  const owner = useSession.getState().user?.id;
  if (!owner || !oneOrderOn(usePlatformSettings.getState().settings)) return;
  return useOrderLinks.getState().requests[owner + ":" + order];
}

export function useOrderRequest(order: string) {
  const owner = useSession(s => s.user?.id);
  const enabled = usePlatformSettings(s => oneOrderOn(s.settings));
  return useOrderLinks(s => owner && enabled ? s.requests[owner + ":" + order] : undefined);
}
