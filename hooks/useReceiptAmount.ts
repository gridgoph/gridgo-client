import { useEffect } from "react";

import type { PaymentDraftStore } from "@/store/checkoutPayment";

/** The amount that was due when the receipt on this form was added, kept with that file. */
export function useReceiptAmount(store: PaymentDraftStore, fileId: string | null | undefined, dueMinor: number | null): number | null {
  const sentMinor = store((state) => (fileId ? state.receiptAmounts[fileId] : undefined));
  useEffect(() => {
    if (fileId && dueMinor != null) store.getState().noteReceiptAmount(fileId, dueMinor);
  }, [store, fileId, dueMinor]);
  return sentMinor ?? null;
}
