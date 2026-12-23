import { useCallback, useEffect, useRef, useState } from "react";
import { Platform } from "react-native";
import { useStore } from "zustand";

import * as api from "@/lib/api";
import { artworkErrorMessage, normalizeFileName } from "@/lib/artworkUpload";
import { PROOF_ACCEPTED, PROOF_MAX_MIB, PROOF_MIME_TYPES } from "@/lib/checkout";
import { FILE_PICKER_NEEDS_REBUILD, getDocumentPickerNative } from "@/lib/nativeModules";
import { androidPicker, discardPickerCopy, isPickerCopy, PICK_READ_ERROR, pickForAttempt, type PickedAsset, type PickResult } from "@/lib/expressPicker";
import { liveGeneration } from "@/lib/live";
import { referenceFromOcr } from "@/lib/receiptOcr";
import { askReceiptSource, asksReceiptSource, pickReceiptPhoto, type ReceiptSourceQuestion } from "@/lib/receiptPicker";
import { recognizeReceiptFromUri } from "@/lib/receiptOcrRecognize";
import type { PreparedAsset } from "@/lib/upload/compress";
import { startUpload } from "@/lib/upload/send";
import {
  askedAmount,
  draftOf,
  EMPTY_PROOF,
  useCheckoutPayment,
  type PaymentProofState,
} from "@/store/checkoutPayment";
import { CHECKOUT_RECEIPT_LOST, payWindowClosed } from "@/lib/pickerResume";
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
  /**
   * An Express order's QR receipt: the order is written down before the
   * picker opens so Android can return the result to that order after a restart.
   */
  resumeOrderId: string | null = null,
  /** That order's pay window (GRIDGO's `payBy`): a screenshot that answers after it is dropped. */
  resumePayBy: string | null = null,
  /**
   * Regular checkout: the version of the basket `cartId` names. Android can end
   * the app behind this picker too, so the basket is written down the same way.
   */
  resumeBasketVersion: number | null = null,
) {
  // Each form reads its own key's draft, bound or set aside, so a form left
  // mounted under another order's form still shows its receipt (review of #557).
  const proof = useStore(paymentStore, (state) => draftOf(state, cartId, "proof"));
  const ocr = useStore(paymentStore, (state) => draftOf(state, cartId, "ocr"));
  const bind = useStore(paymentStore, (state) => state.bind);
  const setProof = useStore(paymentStore, (state) => state.setProof);
  const setOcr = useStore(paymentStore, (state) => state.setOcr);
  const handleRef = useRef<api.UploadHandle | null>(null);
  /** The picked screenshot and its idempotency key: Try again sends the same file. */
  const lastRef = useRef<{ asset: PreparedAsset; key: string | null; reading: Promise<void> } | null>(null);

  useEffect(() => {
    bind(cartId);
  }, [bind, cartId]);

  /**
   * A store with a draft per key hands the picker to the form that asks: a
   * form back on screen after another order's form takes its own key again.
   */
  const claim = useCallback(() => {
    const state = paymentStore.getState();
    if (cartId && state.keepsPerKey && state.cartId !== cartId) state.bind(cartId);
  }, [cartId, paymentStore]);

  // An Express receipt attempt lives exactly as long as its pay panel
  // (gridgo-client#548): when the panel goes (left, or "Time to pay ran out"),
  // the attempt ends, its record goes, a picker still being prepared never
  // opens, and a screenshot that answers later is dropped.
  const panelMounted = useRef(false);
  useEffect(() => {
    panelMounted.current = true;
    return () => {
      panelMounted.current = false;
      if (resumeOrderId) discardPickerCopy(lastRef.current?.asset.uri);
      const attempt = usePickerResume.getState().attempt;
      if (resumeOrderId && attempt?.orderId === resumeOrderId) void usePickerResume.getState().settled(attempt.id);
    };
  }, [resumeOrderId]);

  /** iPhone's "Photos or Files" while it is open: a second tap does not ask twice, and it goes with its form. */
  const askingRef = useRef<ReceiptSourceQuestion | null>(null);
  useEffect(() => () => askingRef.current?.close(), []);

  const readReference = useCallback(
    (uri: string, isCurrent: () => boolean) => {
      setOcr({ status: "reading", reference: null });
      return (async () => {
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
        // The receipt reader and the upload share this one cache copy. Checkout still shows it.
        const previewed = resumeBasketVersion != null;
        if (!previewed) void last.reading.then(() => discardPickerCopy(asset.uri));
        if (lastRef.current === last) lastRef.current = null;
        if (!isCurrent()) {
          if (previewed) void last.reading.then(() => discardPickerCopy(asset.uri));
          return;
        }
        setProof({
          phase: "stored",
          fileName: file.originalFilename || asset.name,
          fileId: file.fileId,
          // Native Android's temporary copy is deleted as soon as the reader finishes.
          localUri: isPickerCopy(asset.uri) && !previewed ? null : asset.uri,
          progress: 1,
          error: null,
        });
      } catch (error) {
        if (!isCurrent()) {
          discardPickerCopy(asset.uri);
          return;
        }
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
    [purpose, resumeBasketVersion, setProof],
  );

  /**
   * Send the same screenshot again after it failed: no picker, the reference
   * and what was read from the picture stay as they are.
   */
  const retry = useCallback(async () => {
    claim();
    const owner = liveGeneration();
    const generation = paymentStore.getState().generation;
    const isCurrent = () => {
      const state = paymentStore.getState();
      return state.cartId === cartId && state.generation === generation && liveGeneration() === owner;
    };
    if (!cartId || !lastRef.current || paymentStore.getState().proof.phase !== "failed") return;
    await sendProof(isCurrent);
  }, [cartId, claim, paymentStore, sendProof]);

  const pickOrRecover = useCallback(async (recovered?: PickedAsset, recoveredAskedMinor: number | null = null) => {
    if (askingRef.current) return;
    claim();
    const owner = liveGeneration();
    let generation = paymentStore.getState().generation;
    const isCurrent = () => {
      const state = paymentStore.getState();
      return state.cartId === cartId && state.generation === generation && liveGeneration() === owner;
    };
    if (!cartId || !isCurrent()) {
      discardPickerCopy(recovered?.uri);
      return;
    }
    // Read before the picker opens: a total that rises while the client chooses is not what they paid.
    const askedMinor = recovered && resumeBasketVersion != null ? recoveredAskedMinor : askedAmount(paymentStore.getState());
    const beginProof = () => {
      discardPickerCopy(paymentStore.getState().proof.localUri ?? undefined);
      generation = paymentStore.getState().beginProof(askedMinor);
      handleRef.current?.cancel();
      handleRef.current = null;
      discardPickerCopy(lastRef.current?.asset.uri);
      lastRef.current = null;
    };
    const panelLive = () => !resumeOrderId || (panelMounted.current && !payWindowClosed(resumePayBy));
    let result: PickResult;
    let fromPhotos = false;
    if (recovered) {
      result = { canceled: false, assets: [recovered] };
    } else {
      // Only Android ends the app behind a picker, so elsewhere checkout picks as it always did.
      const basketVersion = Platform.OS === "android" ? resumeBasketVersion : null;
      const resumes = resumeOrderId != null || basketVersion != null;
      const android = resumes ? androidPicker() : null;
      const picker = android ? null : getDocumentPickerNative();
      if (!android && !picker) {
        beginProof();
        setProof({ ...EMPTY_PROOF, phase: "failed", error: FILE_PICKER_NEEDS_REBUILD });
        return;
      }
      const resume = usePickerResume.getState();
      const { reference, autofilledReference, qrMinor } = paymentStore.getState();
      const typed = reference === autofilledReference ? "" : reference;
      const attempt = resumeOrderId
        ? await resume.begin({
            kind: "express_receipt",
            orderId: resumeOrderId,
            ...(android ? { payBy: resumePayBy, reference: typed } : {}),
          })
        : basketVersion != null
        ? await resume.begin({ kind: "checkout_receipt", cartId, cartVersion: basketVersion, reference: typed, askedMinor, qrMinor })
        : null;
      if (resumes && !attempt) return;
      try {
        if (!isCurrent() || !panelLive()) return;
        if (attempt) resume.launched(attempt);
        if (!android && asksReceiptSource()) {
          askingRef.current = askReceiptSource();
          const source = await askingRef.current.answer.finally(() => { askingRef.current = null; });
          if (!source || !isCurrent() || !panelLive()) return;
          fromPhotos = source === "photos";
        }
        result = android && attempt
          ? await pickForAttempt(android, attempt, PROOF_MIME_TYPES, 1)
          : fromPhotos
          ? await pickReceiptPhoto()
          : await picker!.getDocumentAsync({ type: PROOF_MIME_TYPES, multiple: false, copyToCacheDirectory: true });
      } catch (error) {
        if (!isCurrent() || !panelLive()) return;
        beginProof();
        setProof({
          ...EMPTY_PROOF,
          phase: "failed",
          error: error instanceof Error && error.message === PICK_READ_ERROR
            ? PICK_READ_ERROR
            : "The picker did not open. Try again, and check GRIDGO has access to your photos.",
        });
        return;
      } finally {
        if (attempt) void resume.settled(attempt);
      }
    }
    if (result.canceled) return;
    if (!isCurrent() || !panelLive()) {
      discardPickerCopy(result.assets[0]?.uri);
      return;
    }
    beginProof();

    const asset = result.assets?.[0];
    if (!asset?.uri) {
      setProof({
        ...EMPTY_PROOF,
        phase: "failed",
        error: "That file could not be read. Take the screenshot again, or pick it from Photos.",
      });
      return;
    }

    const fileName = normalizeFileName(asset.name);
    // A big photo is made smaller before it is sent, and weighed again then.
    if (!fromPhotos && typeof asset.size === "number" && asset.size > PROOF_MAX_MIB * 1024 * 1024) {
      discardPickerCopy(asset.uri);
      setProof({
        ...EMPTY_PROOF,
        phase: "failed",
        fileName,
        error: `A receipt screenshot has to be under ${PROOF_MAX_MIB} MB. Send the screenshot rather than the whole photo.`,
      });
      return;
    }

    lastRef.current = {
      reading: readReference(asset.uri, isCurrent),
      asset: {
        uri: asset.uri,
        name: fileName,
        mimeType: asset.mimeType ?? null,
        file: "file" in asset ? (asset as { file?: Blob }).file : undefined,
        size: typeof asset.size === "number" ? asset.size : null,
      },
      key: null,
    };
    await sendProof(isCurrent);
  }, [cartId, claim, paymentStore, readReference, resumeBasketVersion, resumeOrderId, resumePayBy, setProof, sendProof]);

  const pick = useCallback(() => pickOrRecover(), [pickOrRecover]);

  // A cold return goes through the same size check, OCR and upload. Never
  // submit a payment automatically or bind a screenshot to a different order.
  useEffect(() => {
    if (!resumeOrderId || !cartId) return;
    const receipt = usePickerResume.getState().takeReceipt(resumeOrderId);
    if (!receipt) return;
    if (payWindowClosed(resumePayBy) || (receipt.payBy !== undefined && receipt.payBy !== resumePayBy)) {
      discardPickerCopy(receipt.assets[0]?.uri);
      return;
    }
    if (receipt.reference) paymentStore.getState().setReference(receipt.reference);
    void pickOrRecover(receipt.assets[0]);
  }, [cartId, paymentStore, pickOrRecover, resumeOrderId, resumePayBy]);

  // The same for a regular checkout, into the basket it was picked for and no
  // other. It only fills the form: placing the order stays the client's tap.
  const [returned, setReturned] = useState(false);
  const checkoutWaiting = usePickerResume((state) => resumeBasketVersion != null && state.checkout?.cartId === cartId);
  if (checkoutWaiting && !returned) setReturned(true);
  useEffect(() => {
    if (!checkoutWaiting || !cartId) return;
    const receipt = usePickerResume.getState().takeCheckout(cartId);
    if (!receipt) return;
    // Anything the client has entered here since is newer than what was saved.
    const form = paymentStore.getState();
    if (receipt.reference && !form.reference.trim()) form.setReference(receipt.reference);
    if (form.proof.phase === "sending" || form.proof.phase === "stored") {
      discardPickerCopy(receipt.assets[0]?.uri);
      return;
    }
    if (receipt.assets.length) {
      void pickOrRecover(receipt.assets[0], receipt.askedMinor);
      return;
    }
    paymentStore.getState().beginProof();
    setProof({ ...EMPTY_PROOF, phase: "failed", error: CHECKOUT_RECEIPT_LOST });
  }, [cartId, checkoutWaiting, paymentStore, pickOrRecover, setProof]);

  const reset = useCallback(() => {
    const state = paymentStore.getState();
    if (state.cartId !== cartId) return;
    discardPickerCopy(state.proof.localUri ?? undefined);
    state.beginProof();
    state.setReference("");
    handleRef.current?.cancel();
    handleRef.current = null;
    discardPickerCopy(lastRef.current?.asset.uri);
    lastRef.current = null;
  }, [cartId, paymentStore]);

  return { state: proof, ocr, pick, retry, reset, claim, returned };
}
