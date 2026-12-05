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
  // A reset while this screen stays mounted starts a new draft: it gets its own default.
  const draft = useExpress((state) => state.draftId);
  const phase = useRef<{ draft: number; phase: Phase }>({ draft, phase: "idle" });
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
    if (phase.current.draft !== draft) phase.current = { draft, phase: "idle" };
    const mark = (next: Phase) => {
      if (phase.current.draft === draft) phase.current.phase = next;
    };
    const run = (ask: boolean) => {
      if (useExpress.getState().place) {
        mark("done");
        return;
      }
      mark("reading");
      const flow = expressFlow();
      const current = () => live.current.mounted && live.current.enabled && expressFlow() === flow && !useExpress.getState().place;
      const stillWanted = () => current() && live.current.needed;
      useExpress.getState().setLocating(true);
      void resolveDefaultPlace(ask, defaultPlaceDeps(() => api.listAddresses()), stillWanted).then((found) => {
        if (expressFlow() !== flow) return;
        useExpress.getState().setLocating(false);
        if (found.kind === "undecided") {
          mark("undecided");
          // The client reached the step while the quiet read was out.
          if (!ask && stillWanted()) run(true);
          return;
        }
        mark("done");
        if (!live.current.mounted) return;
        if (found.kind === "none") useExpress.getState().adoptDefaultPlace(null, found.note);
        else useExpress.getState().adoptDefaultPlace(found.place);
      });
    };
    if (!enabled) return;
    if (phase.current.phase === "idle") run(false);
    else if (phase.current.phase === "undecided" && needed) run(true);
  }, [enabled, needed, draft]);
}
