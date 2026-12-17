import type { PlatformSettings } from "@/lib/api";
import { usePlatformSettings } from "@/store/platformSettings";

type Flows = { one?: boolean; older?: boolean; big?: boolean };

export const flowSettings = ({ one = false, older = false, big = false }: Flows) =>
  ({ oneOrderFlow: { enabled: one }, newOrderFlow: { enabled: older }, bigOrders: { enabled: big } }) as PlatformSettings;

/** Set the order flow switches as GRIDGO answered them, keeping the other settings. */
export function setFlows(flows: Flows) {
  const settings = { ...usePlatformSettings.getState().settings, ...flowSettings(flows) } as PlatformSettings;
  usePlatformSettings.setState({ settings });
}
