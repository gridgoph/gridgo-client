import { useEffect, useState } from "react";
import { useAppActive } from "@/hooks/useAppActive";
import { flowRequest } from "@/lib/oneFlowRequest";
import { userFacingError } from "@/lib/copy";
import { oneBase, type Admin } from "@/lib/oneOrder";
import { PREVIEW_POLL_LIMIT, PREVIEW_STALLED, waitForPreviewPoll } from "@/store/express";

// Retain the previous view during a refresh. Only a fresh answer for this
// exact job can enable the next action. Pending analysis is never "no shops".
export function useOneQuote<T extends object>(route: "calendar" | "shops", body: object | null) {
  const foreground = useAppActive();
  const payload = body && JSON.stringify(body);
  const [attempt, retry] = useState(0);
  const [view, setView] = useState<{ data?: T; admin?: Admin; key?: string; error?: string }>({});
  const key = foreground && payload ? attempt + ":" + payload : null;
  useEffect(() => {
    if (!key || !payload) return;
    const controller = new AbortController();
    const { signal } = controller;
    async function load() {
      try {
        for (let i = 0; i < PREVIEW_POLL_LIMIT && !signal.aborted; i++) {
          const result = await flowRequest<T | Admin | { previewPending: true }>(oneBase + "/" + route, {
            method: "POST", body: payload, signal,
          });
          if (signal.aborted) return;
          if ("previewPending" in result && result.previewPending) {
            await waitForPreviewPoll(signal);
            continue;
          }
          if ("target" in result && result.target === "admin") setView({ admin: result as Admin, key: key! });
          else setView({ data: result as T, key: key! });
          return;
        }
        if (!signal.aborted) setView(v => ({ data: v.data, key: key!, error: PREVIEW_STALLED }));
      } catch (error) {
        if (!signal.aborted) setView(v => ({ data: v.data, key: key!, error: userFacingError(error, "Couldn’t check availability. Try again.") }));
      }
    }
    setView(v => ({ data: v.data }));
    const timer = setTimeout(load, route === "calendar" ? 300 : 0);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [key, payload, route]);
  const current = !!key && view.key === key;
  return {
    data: view.data, fresh: current && !view.error && !!view.data, loading: !!key && !current,
    admin: current ? view.admin : undefined, error: current ? view.error ?? "" : "", retry: () => retry(n => n + 1),
  };
}
