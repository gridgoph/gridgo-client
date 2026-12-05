import { useEffect, useRef } from "react";

import * as api from "@/lib/api";
import { defaultPlaceDeps, resolveDefaultPlace } from "@/lib/expressPlace";
import { expressFlow, useExpress } from "@/store/express";

type Phase = "idle" | "reading" | "undecided" | "done";

/**
 * Express's default place (lib/expressPlace.ts). On opening, a quiet read:
 * the phone's position when access is granted, the saved place when it was
 * refused. While the phone has not decided, nothing is set until `needed` —
 * the step that first works anything out from the place — and then the
 * system dialog is raised once for this flow. A place already set (chosen by
 * hand, or a request's own place) is never replaced.
 */
export function useExpressDefaultPlace(enabled: boolean, needed: boolean): void {
  const phase = useRef<Phase>("idle");
  const neededNow = useRef(needed);

  useEffect(() => {
    neededNow.current = needed;
    const run = (ask: boolean) => {
      if (useExpress.getState().place) {
        phase.current = "done";
        return;
      }
      phase.current = "reading";
      const flow = expressFlow();
      useExpress.getState().setLocating(true);
      void resolveDefaultPlace(ask, defaultPlaceDeps(() => api.listAddresses())).then((found) => {
        if (expressFlow() !== flow) return;
        useExpress.getState().setLocating(false);
        if (found.kind === "undecided") {
          phase.current = "undecided";
          // The client reached the step while the quiet read was out.
          if (neededNow.current) run(true);
          return;
        }
        phase.current = "done";
        if (found.kind === "none") useExpress.getState().adoptDefaultPlace(null, found.note);
        else useExpress.getState().adoptDefaultPlace(found.place);
      });
    };
    if (!enabled) return;
    if (phase.current === "idle") run(false);
    else if (phase.current === "undecided" && needed) run(true);
  }, [enabled, needed]);
}
