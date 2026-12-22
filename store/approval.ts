import { create } from "zustand";

import { startUpload } from "@/lib/upload/send";
import type { ApprovalMethod } from "@/lib/api";
import { artworkErrorMessage } from "@/lib/artworkUpload";
import { pickImage } from "@/lib/pickImage";
import { signatureIsBlank, signatureKey, type Signature } from "@/lib/signature";
import { uploadSignature } from "@/lib/signatureUpload";

/**
 * The client's approval while it is being given (gridgo-client#248).
 *
 * Keyed by what it approves — a basket (`cart:<id>`) or an order's sample
 * (`order:<id>`) — and bound to the exact version reviewed: the basket's
 * `version`, or the review fingerprint of an order. When that moves, the
 * approval no longer counts and the client is asked again, the same rule
 * GRIDGO applies (`approval_cart_stale` / `approval_snapshot_stale`).
 *
 * Memory only, never persisted, and never given by anything but the client's
 * own tap or hand.
 */
export type ApprovalDraft = {
  method: ApprovalMethod;
  /** The basket version or review fingerprint this was given against. */
  reviewed: string;
  /** Set for a drawn approval. */
  signature: Signature | null;
};

/** The photo of a received sample, on its way to (or stored on) GRIDGO. */
export type SamplePhotoUpload = {
  phase: "sending" | "stored" | "failed";
  /** Signed sample reviews are tied to one version, including the photo. */
  reviewed?: string;
  fileName: string | null;
  localUri: string | null;
  /** Only a `201` with an id sets this. Transfer progress is not success. */
  fileId: string | null;
  error: string | null;
};

/** `approval_sample_photo`: JPEG, PNG or WebP up to 20 MiB. */
export const SAMPLE_PHOTO_MAX_MIB = 20;

type ApprovalState = {
  drafts: Record<string, ApprovalDraft>;
  samplePhotos: Record<string, SamplePhotoUpload>;
  /** The last signature sent for a scope, so a retry does not send it twice. */
  uploaded: Record<string, { key: string; fileId: string }>;
  approve: (scope: string, reviewed: string) => void;
  sign: (scope: string, reviewed: string, signature: Signature) => void;
  withdraw: (scope: string) => void;
  /** The stored signature's file id, uploading it first when needed. */
  signatureFileId: (scope: string) => Promise<string>;
  pickSamplePhoto: (scope: string, reviewed?: string) => Promise<void>;
  reset: () => void;
};

// A picker can return after the active account has changed. Scope names and
// file URIs can recur, so only the operation that started may finish.
const photos = new Map<string, AbortController>();
const signatures = new Map<string, { controller: AbortController; draft: ApprovalDraft; result: Promise<string> }>();

function cancelScope(scope: string) {
  photos.get(scope)?.abort();
  photos.delete(scope);
  signatures.get(scope)?.controller.abort();
  signatures.delete(scope);
}

export const useApproval = create<ApprovalState>((set, get) => ({
  drafts: {},
  samplePhotos: {},
  uploaded: {},
  approve: (scope, reviewed) =>
    set({ drafts: { ...get().drafts, [scope]: { method: "one_tap", reviewed, signature: null } } }),
  sign: (scope, reviewed, signature) =>
    set({ drafts: { ...get().drafts, [scope]: { method: "drawn", reviewed, signature } } }),
  reset: () => {
    for (const scope of [...photos.keys(), ...signatures.keys()]) cancelScope(scope);
    set({ drafts: {}, uploaded: {}, samplePhotos: {} });
  },
  withdraw: (scope) => {
    cancelScope(scope);
    const drafts = { ...get().drafts };
    const uploaded = { ...get().uploaded };
    const samplePhotos = { ...get().samplePhotos };
    delete drafts[scope];
    delete uploaded[scope];
    delete samplePhotos[scope];
    set({ drafts, uploaded, samplePhotos });
  },
  signatureFileId: async (scope) => {
    const draft = get().drafts[scope];
    const signature = draft?.signature;
    if (!signature || signatureIsBlank(signature)) throw new Error("signature_missing");
    const key = signatureKey(signature);
    const held = get().uploaded[scope];
    if (held?.key === key) return held.fileId;
    const pending = signatures.get(scope);
    if (pending?.draft === draft) return pending.result;
    pending?.controller.abort();
    const controller = new AbortController();
    const result = uploadSignature(signature, controller.signal).then((fileId) => {
      if (controller.signal.aborted || get().drafts[scope] !== draft) throw new Error("signature_missing");
      set({ uploaded: { ...get().uploaded, [scope]: { key, fileId } } });
      return fileId;
    }).finally(() => {
      if (signatures.get(scope)?.controller === controller) signatures.delete(scope);
    });
    signatures.set(scope, { controller, draft, result });
    return result;
  },
  pickSamplePhoto: async (scope, reviewed) => {
    if (photos.has(scope)) return;
    const controller = new AbortController();
    photos.set(scope, controller);
    const write = (photo: SamplePhotoUpload) => {
      if (!controller.signal.aborted) set({ samplePhotos: { ...get().samplePhotos, [scope]: { ...photo, reviewed } } });
    };
    try {
      const picked = await pickImage();
      if (controller.signal.aborted || !picked) return;
      if ("error" in picked) {
        write({ phase: "failed", fileName: null, localUri: null, fileId: null, error: picked.error });
        return;
      }
      const { asset } = picked;
      const base = { fileName: asset.name, localUri: asset.uri, fileId: null };
      if (asset.size != null && asset.size > SAMPLE_PHOTO_MAX_MIB * 1024 * 1024) {
        write({ ...base, phase: "failed", error: `This photo is over ${SAMPLE_PHOTO_MAX_MIB} MB. Choose a smaller image.` });
        return;
      }
      write({ ...base, phase: "sending", error: null });
      if (controller.signal.aborted) return;
      try {
        const transfer = startUpload(asset, "approval_sample_photo");
        controller.signal.addEventListener("abort", () => transfer.cancel(), { once: true });
        const file = await transfer.done;
        write({ ...base, phase: "stored", fileId: file.fileId, error: null });
      } catch (error) {
        write({ ...base, phase: "failed", error: `${artworkErrorMessage(error)} GRIDGO takes JPEG, PNG or WebP photos.` });
      }
    } finally {
      if (photos.get(scope) === controller) photos.delete(scope);
    }
  },
}));

export function cartApprovalScope(cartId: string): string {
  return `cart:${cartId}`;
}

export function sampleApprovalScope(orderId: string): string {
  return `order:${orderId}`;
}

export type ApprovalStatus = "missing" | "given" | "stale";

/**
 * Whether the approval still counts for what is on screen now. A drawn
 * approval counts only with ink; one tap never counts for a drawn order.
 */
export function approvalStatus(
  draft: ApprovalDraft | undefined,
  method: ApprovalMethod,
  reviewed: string,
): ApprovalStatus {
  if (!draft) return "missing";
  if (method === "drawn" && (draft.method !== "drawn" || signatureIsBlank(draft.signature))) return "missing";
  return draft.reviewed === reviewed ? "given" : "stale";
}
