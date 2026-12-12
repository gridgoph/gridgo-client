import { useEffect } from "react";

import * as api from "@/lib/api";
import { demandBody } from "@/lib/expressDemand";
import { hasActiveSession } from "@/lib/sessionGuard";
import { expressFlow, useExpress } from "@/store/express";
import { useSession } from "@/store/session";

/** Express flows that already sent their look: once per "Who prints it?" visit, whatever re-renders or re-reads. */
const sentFlows = new Set<number>();

/**
 * Clients waiting (gridgo-api#583, piece C2): the map tells GRIDGO once that
 * this client wants to print now, so a closed shop nearby can hear of it.
 *
 * Fire and forget: nothing waits on it, nothing reads its answer, and a
 * failure (offline, an older server, the switch off) is silent. Never sent
 * for a signed-out client, a How to order sample, a group member's files or
 * a waiting request's next shop, and never twice in one Express flow.
 */
export function useExpressDemand(): void {
  const signedIn = useSession((state) => hasActiveSession(state.user));
  const prints = useExpress((state) => state.prints);
  const files = useExpress((state) => state.files);
  const place = useExpress((state) => state.place);
  const fulfilment = useExpress((state) => state.fulfilment);
  useEffect(() => {
    if (!signedIn) return;
    const flow = expressFlow();
    if (sentFlows.has(flow)) return;
    const state = useExpress.getState();
    if (state.sample || state.group || state.rerouteFor) return;
    // A delivery look goes from a saved drop-off, as the map reads it.
    if (fulfilment === "delivery" && !place?.addressId) return;
    const body = demandBody({ prints, files, place, fulfilment });
    if (!body) return;
    sentFlows.add(flow);
    void api.sendExpressDemand(body).catch(() => undefined);
  }, [signedIn, prints, files, place, fulfilment]);
}
