import { useCallback, useEffect, useRef } from "react";

import * as api from "@/lib/api";
import { artworkErrorMessage, normalizeFileName } from "@/lib/artworkUpload";
import { PROOF_ACCEPTED, PROOF_MAX_MIB, PROOF_MIME_TYPES } from "@/lib/checkout";
import { FILE_PICKER_NEEDS_REBUILD } from "@/lib/nativeModules";
import { RECEIPT_PICK_LOST } from "@/lib/pickerResume";
import { openReceiptPicker, pendingReceipt, type ReceiptAsset, type ReceiptPick } from "@/lib/receiptPicker";
import { liveGeneration } from "@/lib/live";
import { OCR_IDLE, referenceFromOcr } from "@/lib/receiptOcr";
import { recognizeReceiptFromUri } from "@/lib/receiptOcrRecognize";
import type { PreparedAsset } from "@/lib/upload/compress";
import { startUpload } from "@/lib/upload/send";
import {
  EMPTY_PROOF,
  useCheckoutPayment,
  type PaymentProofState,
} from "@/store/checkoutPayment";
import { usePickerResume } from "@/store/pickerResume";

export type { PaymentProofState };

/**
 * The screenshot of the QR payment.
 *
 * GRIDGO does not take the money — the client pays from their own wallet and
 * hands over the receipt and its reference, and Operations matches both against
 * the GRIDGO wallet by hand. Checkout will not accept the order without the
 * screenshot, so it is uploaded here, ahead of the button, and the reference is
 * typed beside it.
 *
 * State lives in `useCheckoutPayment` so leaving checkout to set an address
 * does not throw the screenshot and the reference away.
 */
export function usePaymentProof(
  cartId: string | null,
  paymentStore = useCheckoutPayment,
  purpose = "payment_proof",
  /** The Express order whose pay panel this is: a restarted app returns to it (gridgo-client#548). */
  resumeOrderId: string | null = null,
) {
  const bound = paymentStore((state) => state.cartId === cartId);
  const proof = paymentStore((state) => state.proof);
  const ocr = paymentStore((state) => state.ocr);
  const bind = paymentStore((state) => state.bind);
  const setProof = paymentStore((state) => state.setProof);
  const setOcr = paymentStore((state) => state.setOcr);
  const handleRef = useRef<api.UploadHandle | null>(null);
  /** The picked screenshot and its idempotency key: Try again sends the same file. */
  const lastRef = useRef<{ asset: PreparedAsset; key: string | null } | null>(null);

  useEffect(() => {
    bind(cartId);
  }, [bind, cartId]);

  const readReference = useCallback(
    (uri: string, isCurrent: () => boolean) => {
      setOcr({ status: "reading", reference: null });
      void (async () => {
        try {
          const raw = await recognizeReceiptFromUri(uri, isCurrent);
          if (!isCurrent()) return;
          const reference = referenceFromOcr(raw);
          setOcr(
            reference
              ? { status: "filled", reference }
              : { status: "unreadable", reference: null },
          );
          if (reference) paymentStore.getState().applyOcrReference(reference);
        } catch {
          if (!isCurrent()) return;
          setOcr({ status: "unreadable", reference: null });
        }
      })();
    },
    [paymentStore, setOcr],
  );

  /** Send the kept screenshot; a retry reuses its idempotency key. */
  const sendProof = useCallback(
    async (isCurrent: () => boolean) => {
      const last = lastRef.current;
      if (!last) return;
      const { asset } = last;
      setProof({
        phase: "sending",
        fileName: asset.name,
        fileId: null,
        localUri: asset.uri,
        progress: 0,
        error: null,
      });
      const handle = startUpload(
        asset,
        purpose,
        (fraction) => {
          if (isCurrent()) setProof((prev) => (prev.phase === "sending" ? { ...prev, progress: fraction } : prev));
        },
        { idempotencyKey: last.key },
      );
      last.key = handle.key;
      handleRef.current = handle;

      try {
        const file = await handle.done;
        if (!isCurrent()) return;
        setProof({
          phase: "stored",
          fileName: file.originalFilename || asset.name,
          fileId: file.fileId,
          localUri: asset.uri,
          progress: 1,
          error: null,
        });
      } catch (error) {
        if (!isCurrent()) return;
        setProof({
          ...EMPTY_PROOF,
          phase: "failed",
          fileName: asset.name,
          localUri: asset.uri,
          error: `${artworkErrorMessage(error)} GRIDGO takes ${PROOF_ACCEPTED} for a receipt.`,
        });
      } finally {
        if (handleRef.current === handle) handleRef.current = null;
      }
    },
    [purpose, setProof],
  );

  /**
   * Send the same screenshot again after it failed: no picker, the reference
   * and what was read from the picture stay as they are.
   */
  const retry = useCallback(async () => {
    const owner = liveGeneration();
    const generation = paymentStore.getState().generation;
    const isCurrent = () => {
      const state = paymentStore.getState();
      return state.cartId === cartId && state.generation === generation && liveGeneration() === owner;
    };
    if (!cartId || !lastRef.current || paymentStore.getState().proof.phase !== "failed") return;
    await sendProof(isCurrent);
  }, [cartId, paymentStore, sendProof]);

  /** A picked screenshot: checked, read for its reference, then sent. */
  const accept = useCallback(
    async (asset: ReceiptAsset | null, isCurrent: () => boolean) => {
      if (!asset?.uri) {
        setProof({
          ...EMPTY_PROOF,
          phase: "failed",
          error: "That file could not be read. Take the screenshot again, or pick it from Photos.",
        });
        return;
      }

      const fileName = normalizeFileName(asset.name);
      if (typeof asset.size === "number" && asset.size > PROOF_MAX_MIB * 1024 * 1024) {
        setProof({
          ...EMPTY_PROOF,
          phase: "failed",
          fileName,
          error: `A receipt screenshot has to be under ${PROOF_MAX_MIB} MB. Send the screenshot rather than the whole photo.`,
        });
        return;
      }

      readReference(asset.uri, isCurrent);
      lastRef.current = {
        asset: {
          uri: asset.uri,
          name: fileName,
          mimeType: asset.mimeType,
          file: asset.file,
          size: asset.size,
        },
        key: null,
      };
      await sendProof(isCurrent);
    },
    [readReference, setProof, sendProof],
  );

  const pick = useCallback(async () => {
    const owner = liveGeneration();
    let generation = paymentStore.getState().generation;
    const isCurrent = () => {
      const state = paymentStore.getState();
      return state.cartId === cartId && state.generation === generation && liveGeneration() === owner;
    };
    if (!cartId || !isCurrent()) return;
    const beginProof = () => {
      generation = paymentStore.getState().beginProof();
      handleRef.current?.cancel();
      handleRef.current = null;
      lastRef.current = null;
    };
    // Written down before the picker opens: Android may close GRIDGO behind it (gridgo-client#548).
    if (resumeOrderId) await usePickerResume.getState().open({ kind: "express_receipt", orderId: resumeOrderId });
    let result: ReceiptPick;
    try {
      result = await openReceiptPicker(PROOF_MIME_TYPES);
    } catch {
      if (!isCurrent()) return;
      beginProof();
      setProof({
        ...EMPTY_PROOF,
        phase: "failed",
        error: "The picker did not open. Try again, and check GRIDGO has access to your photos.",
      });
      return;
    } finally {
      if (resumeOrderId) usePickerResume.getState().close();
    }
    if (result.status === "unavailable") {
      beginProof();
      setProof({
        ...EMPTY_PROOF,
        phase: "failed",
        error: FILE_PICKER_NEEDS_REBUILD,
      });
      return;
    }
    if (!isCurrent() || result.status === "canceled") return;
    beginProof();
    await accept(result.asset, isCurrent);
  }, [cartId, paymentStore, resumeOrderId, setProof, accept]);

  // Android closed GRIDGO behind the picker and this is the restarted app back
  // on the same order: the photo picker kept the screenshot, so it is added as
  // if the pick had just returned; without it the client is told to add it again.
  useEffect(() => {
    if (!resumeOrderId || !cartId) return;
    const record = usePickerResume
      .getState()
      .consume((row) => row.kind === "express_receipt" && row.orderId === resumeOrderId);
    if (!record) return;
    const owner = liveGeneration();
    const generation = paymentStore.getState().beginProof();
    const isCurrent = () => {
      const state = paymentStore.getState();
      return state.cartId === cartId && state.generation === generation && liveGeneration() === owner;
    };
    void (async () => {
      const asset = await pendingReceipt();
      if (!isCurrent()) return;
      if (asset) {
        await accept(asset, isCurrent);
        return;
      }
      setProof({ ...EMPTY_PROOF, phase: "failed", error: RECEIPT_PICK_LOST });
    })();
  }, [resumeOrderId, cartId, paymentStore, accept, setProof]);

  const reset = useCallback(() => {
    const state = paymentStore.getState();
    if (state.cartId !== cartId) return;
    state.beginProof();
    state.setReference("");
    handleRef.current?.cancel();
    handleRef.current = null;
    lastRef.current = null;
  }, [cartId, paymentStore]);

  return { state: bound ? proof : EMPTY_PROOF, ocr: bound ? ocr : OCR_IDLE, pick, retry, reset };
}
