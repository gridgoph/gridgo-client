import { useEffect, useRef } from "react";
import { previewsSettled, readsPrintersOnPreview, useExpress } from "@/store/express";

/** Coalesce Preview edits while requesting prices as soon as pending pages settle. */
export function useExpressPrinterRead(enabled: boolean) {
  const step = useExpress((state) => state.step);
  const prints = useExpress((state) => state.prints);
  const prepared = useExpress((state) => previewsSettled(state, state.prints));
  const previewReads = useExpress(readsPrintersOnPreview);
  const place = useExpress((state) => state.place);
  const fulfilment = useExpress((state) => state.fulfilment);
  const sort = useExpress((state) => state.printerSort);
  const wasPrepared = useRef(prepared);
  const reads = enabled && (step === "printer" || (step !== "pay" && previewReads));
  useEffect(() => {
    const justPrepared = prepared && !wasPrepared.current;
    wasPrepared.current = prepared;
    if (!reads) return;
    const store = useExpress.getState();
    if (justPrepared || store.step !== "preview") {
      void store.loadPrinters();
      return;
    }
    const timer = setTimeout(() => void useExpress.getState().loadPrinters(), 450);
    return () => clearTimeout(timer);
  }, [reads, prints, prepared, place, fulfilment, sort]);
}
