import { useEffect, useRef } from "react";

import * as api from "@/lib/api";
import { defaultPlaceDeps, resolveDefaultPlace } from "@/lib/expressPlace";
import { expressFlow, useExpress } from "@/store/express";

type Phase = "idle" | "reading" | "undecided" | "done";

/**
 * Express's default place (lib/expressPlace.ts). On opening, a quiet read:
 * the phone's position when access is granted, the saved place when it was
 * refused. While the phone has not decided, nothing is set until `needed` —
 * the focused step that first works anything out from the place — and then
 * the system dialog is raised once for this flow. Right before the dialog the
 * hook checks it is still wanted: same flow, still mounted, enabled, needed,
 * and no place chosen meanwhile. A place already set (chosen by hand, or a
 * request's own place) is never replaced.
 */
export function useExpressDefaultPlace(enabled: boolean, needed: boolean): void {
  const phase = useRef<Phase>("idle");
  const live = useRef({ mounted: true, enabled, needed });

  useEffect(() => {
    const now = live.current;
    now.mounted = true;
    return () => {
      now.mounted = false;
    };
  }, []);

  useEffect(() => {
    live.current.enabled = enabled;
    live.current.needed = needed;
    const run = (ask: boolean) => {
      if (useExpress.getState().place) {
        phase.current = "done";
        return;
      }
      phase.current = "reading";
      const flow = expressFlow();
      const current = () => live.current.mounted && live.current.enabled && expressFlow() === flow && !useExpress.getState().place;
      const stillWanted = () => current() && live.current.needed;
      useExpress.getState().setLocating(true);
      void resolveDefaultPlace(ask, defaultPlaceDeps(() => api.listAddresses()), stillWanted).then((found) => {
        if (expressFlow() !== flow) return;
        useExpress.getState().setLocating(false);
        if (found.kind === "undecided") {
          phase.current = "undecided";
          // The client reached the step while the quiet read was out.
          if (!ask && stillWanted()) run(true);
          return;
        }
        phase.current = "done";
        if (!live.current.mounted) return;
        if (found.kind === "none") useExpress.getState().adoptDefaultPlace(null, found.note);
        else useExpress.getState().adoptDefaultPlace(found.place);
      });
    };
    if (!enabled) return;
    if (phase.current === "idle") run(false);
    else if (phase.current === "undecided" && needed) run(true);
  }, [enabled, needed]);
}
