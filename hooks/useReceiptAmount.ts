import { useEffect } from "react";
import { useStore } from "zustand";

import type { PaymentDraftStore } from "@/store/checkoutPayment";

/**
 * The amount the receipt on this form was paid against: the one on the QR when
 * it was last opened, else what was due when the screenshot was picked. A total
 * that moves while the client pays or the file uploads does not change it.
 */
export function useReceiptAmount(
  store: PaymentDraftStore,
  fileId: string | null | undefined,
  dueMinor: number | null,
  qrOpen = false,
): number | null {
  const sentMinor = useStore(store, (state) => (fileId ? state.receiptAmounts[fileId] : undefined));
  useEffect(() => {
    store.getState().noteDue(dueMinor, qrOpen);
  }, [store, dueMinor, qrOpen]);
  useEffect(() => {
    if (fileId && dueMinor != null) store.getState().noteReceiptAmount(fileId, dueMinor);
  }, [store, fileId, dueMinor]);
  return sentMinor ?? null;
}
