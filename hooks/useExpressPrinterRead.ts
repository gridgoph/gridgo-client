import { useEffect, useRef } from "react";
import { previewsSettled, readsPrintersOnPreview, useExpress } from "@/store/express";

/**
 * The one owner of the printer read on the Express route: coalesce Preview
 * edits, request prices as soon as pending pages settle, and on "Who prints
 * it?" read for every new place, Pick up or Deliver, sort or print. Coming
 * back to the step, or to the route from a screen over it, reads again; the
 * step shows the list it keeps as being refreshed (gridgo-client#546).
 */
export function useExpressPrinterRead(enabled: boolean, focused = true) {
  const step = useExpress((state) => state.step);
  const prints = useExpress((state) => state.prints);
  const paperOriginal = useExpress((state) => state.paperOriginal);
  const prepared = useExpress((state) => previewsSettled(state, state.prints));
  const previewReads = useExpress(readsPrintersOnPreview);
  const place = useExpress((state) => state.place);
  const fulfilment = useExpress((state) => state.fulfilment);
  const sort = useExpress((state) => state.printerSort);
  const wasPrepared = useRef(prepared);
  const reads = enabled && focused && (step === "printer" || (step !== "pay" && previewReads));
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
  }, [reads, prints, paperOriginal, prepared, place, fulfilment, sort]);
}
