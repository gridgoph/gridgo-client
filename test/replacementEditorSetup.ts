import type * as api from "@/lib/api";
import { acceptFirstOrder } from "@/test/acceptFirstFixtures";

/** A confirmed Express order with one document line, ready for a replacement quote. */
export function replacementOrder(): api.Order {
  return acceptFirstOrder(
    { productionItems: [{ id: "line-1", itemName: "Document" } as api.ProductionItem] },
    {
      printSettings: [
        {
          fileId: "old",
          copies: 1,
          paper: "a4",
          colour: "bw",
          layout: "fit_to_paper",
          sides: "one",
          acceptedWarnings: [],
          pages: null,
          note: "",
        },
      ],
    },
  );
}

export const paidQuote: api.ExpressReplacementQuote = {
  mode: "paid_reaccept",
  quoteStatus: "priced",
  oldUnitCount: 4,
  newUnitCount: 2,
  paidTotalMinor: 1700,
  quotedTotalMinor: 1100,
  differenceMinor: 0,
  requiresPayment: false,
  canSend: true,
};
