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
  const missingFor = useRef<number | null>(null);

  useFocusEffect(useCallback(() => {
    if (!key) {
      setHeld(null);
      return;
    }
    let generation = 0;
    let active = true;
    let reading = false;
    let dirty = false;
    const read = async () => {
      if (missingFor.current === owner) return;
      const mine = ++generation;
      setHeld(null);
      if (reading) {
        dirty = true;
        return;
      }
      reading = true;
      try {
        const rows = await api.listExpressPrinterLocations(product, paper, fulfilment);
        if (mine !== generation || owner !== liveGeneration()) return;
        setHeld({ key, rows });
        useBarangayAreas.getState().locate(homeAreas(rows.filter((row) => row.barangay)));
      } catch (error) {
        // An older server needs only one probe on this visit.
        if (active && printerChoiceMissing(error)) missingFor.current = owner;
      } finally {
        reading = false;
        if (active && dirty) {
          dirty = false;
          void read();
        }
      }
    };
    void read();
    const stop = subscribeLive((resource) => {
      if (["*", "availability", "catalog", "services", "settings", "identity"].includes(resource)) void read();
    });
    return () => { active = false; generation++; stop(); };
  }, [key, product, paper, fulfilment, owner]));
  return held && held.key === key ? held.rows : undefined;
}
