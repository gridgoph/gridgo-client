import { useFocusEffect } from "expo-router";
import { useCallback, useRef, useState } from "react";
import * as api from "@/lib/api";
import type { ExpressPrint } from "@/lib/express";
import { orderProduct } from "@/lib/expressPreview";
import { liveGeneration, subscribeLive } from "@/lib/live";
import { homeAreas } from "@/lib/printerMap";
import { printerChoiceMissing } from "@/lib/whoPrints";
import { useBarangayAreas } from "@/store/barangayAreas";
import { useSession } from "@/store/session";

/** Warm the map while the client picks files. A directory row is never an offer. */
export function usePrinterLocations(
  prints: ExpressPrint[],
  plans: boolean,
  fulfilment: api.FulfilmentMode,
  enabled: boolean,
) {
  const client = useSession((state) => state.user?.role === "client" ? state.user.id : null);
  const owner = liveGeneration();
  const product = prints.length ? orderProduct(prints) : plans ? "plans" : "documents";
  const papers = prints.map((p) => p.product === "plans" ? p.planSize : p.paper);
  const paper = papers.length ? (papers.every((p) => p === papers[0]) ? papers[0] : null) : plans ? null : "a4";
  const key = enabled && client ? JSON.stringify([owner, client, product, paper, fulfilment]) : null;
  const [held, setHeld] = useState<{ key: string; rows: api.ExpressPrinterLocation[] } | null>(null);
  // Each account gets one serial directory reader for this visit, across query changes.
  const visit = useRef<{ owner: number; client: string; pending: Promise<void> | null; missing: boolean } | null>(null);

  useFocusEffect(useCallback(() => {
    if (!key || !client) {
      setHeld(null);
      return;
    }
    if (visit.current?.owner !== owner || visit.current.client !== client) {
      visit.current = { owner, client, pending: null, missing: false };
    }
    const reader = visit.current;
    let generation = 0;
    const read = async () => {
      const mine = ++generation;
      setHeld(null);
      if (reader.pending) await reader.pending;
      if (mine !== generation || reader.missing || reader.owner !== liveGeneration()) return;
      const pending = api.listExpressPrinterLocations(product, paper, fulfilment).then((rows) => {
        if (mine !== generation || reader.owner !== liveGeneration()) return;
        setHeld({ key, rows });
        useBarangayAreas.getState().locate(homeAreas(rows.filter((row) => row.barangay)));
      }).catch((error) => {
        // Route availability applies to this account even when the paper changed mid-read.
        if (printerChoiceMissing(error)) reader.missing = true;
      });
      reader.pending = pending;
      await pending;
      if (reader.pending === pending) reader.pending = null;
    };
    void read();
    const stop = subscribeLive((resource) => {
      if (["*", "availability", "catalog", "services", "settings", "identity"].includes(resource)) void read();
    });
    return () => { generation++; stop(); };
  }, [key, product, paper, fulfilment, owner, client]));
  return held && held.key === key ? held.rows : undefined;
}
