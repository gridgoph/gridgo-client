import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import * as api from "@/lib/api";
import type { ExpressPrint } from "@/lib/express";
import { orderProduct } from "@/lib/expressPreview";
import { liveGeneration, subscribeLive } from "@/lib/live";
import { homeAreas } from "@/lib/printerMap";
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

  useFocusEffect(useCallback(() => {
    if (!key) {
      setHeld(null);
      return;
    }
    let generation = 0;
    const read = async () => {
      const mine = ++generation;
      setHeld(null);
      try {
        const rows = await api.listExpressPrinterLocations(product, paper, fulfilment);
        if (mine !== generation || owner !== liveGeneration()) return;
        setHeld({ key, rows });
        useBarangayAreas.getState().locate(homeAreas(rows.filter((row) => row.barangay)));
      } catch {
        // Older servers have only the file-aware read. It already owns errors and retry.
      }
    };
    void read();
    const stop = subscribeLive((resource) => {
      if (["*", "availability", "catalog", "services", "settings", "identity"].includes(resource)) void read();
    });
    return () => { generation++; stop(); };
  }, [key, product, paper, fulfilment, owner]));
  return held && held.key === key ? held.rows : undefined;
}
