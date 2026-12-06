import { act } from "@testing-library/react-native";

import { AcceptFirstScreen, useAcceptFirstPayment } from "@/components/express/AcceptFirstScreen";
import type * as api from "@/lib/api";
import { FIXED_NOW } from "@/test/acceptFirstFixtures";

/** The accept-first screen for a receipt test, with its handlers. */
export function receiptScreen(order: api.Order, handlers: { onRead?: () => void; onResult?: (result: api.ExpressActionResult) => void } = {}) {
  return (
    <AcceptFirstScreen
      order={order}
      previous={null}
      now={FIXED_NOW}
      onResult={handlers.onResult ?? jest.fn()}
      onShowOrder={jest.fn()}
      onRead={handlers.onRead}
      openReceipt
    />
  );
}

/** A receipt picked and uploaded, with its reference: Send is ready. */
export async function receiptReady(reference = "1234567890"): Promise<void> {
  await act(async () => {
    useAcceptFirstPayment.getState().setProof({ phase: "stored", fileId: "file_receipt", fileName: "receipt.png", localUri: null, error: null, progress: 1 });
    useAcceptFirstPayment.getState().setReference(reference);
  });
}
