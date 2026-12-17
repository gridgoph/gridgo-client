import { request } from "@/lib/api";
import { apiErrorCode } from "@/lib/whoPrints";
import { usePlatformSettings } from "@/store/platformSettings";

/**
 * A call to the one order flow. GRIDGO answers `not_found` on all of them once
 * the flow is switched off, so the switches are read again before the screen
 * hears of it: the order then pauses instead of offering a useless Try again.
 * A request that isn't this client's is `request_not_found` and changes nothing.
 */
export async function flowRequest<T>(path: string, init?: Parameters<typeof request>[1]): Promise<T> {
  try {
    return await request<T>(path, init);
  } catch (error) {
    if (apiErrorCode(error) === "not_found")
      await usePlatformSettings.getState().load({ refresh: true }).catch(() => undefined);
    throw error;
  }
}
