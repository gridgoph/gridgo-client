import { useCallback, useEffect, useRef, useState } from "react";

import * as api from "@/lib/api";
import {
  ARTWORK_ACCEPTED,
  DOCX_CONTENT_TYPE,
  EMPTY_ARTWORK,
  artworkCheckFailure,
  artworkPickRefusal,
  artworkErrorMessage,
  attachErrorMessage,
  artworkStateFromStoredFile,
  normalizeFileName,
  wrongTypeRefusal,
  type ArtworkUploadState,
} from "@/lib/artworkUpload";
import { FILE_PICKER_NEEDS_REBUILD, getDocumentPickerNative } from "@/lib/nativeModules";
import type { PreparedAsset } from "@/lib/upload/compress";
import { measureFileSize } from "@/lib/upload/fileSize";
import { isLocalRefusal, startUpload, uploadErrorCode } from "@/lib/upload/send";

/**
 * Owns one artwork upload, from picking a file to the server confirming it.
 *
 * The same loop serves a brand-new request and a QA correction, so a rejected
 * file is replaced exactly the way it was chosen the first time.
 *
 * Nothing here reports success early. `stored` is only ever reached from a
 * `201` carrying a file id; a progress bar at 100% moves to `saving`.
 */

/** Picker filter. PDFs, Word files and any image — the server judges the real format. */
const PICKER_TYPES = ["application/pdf", DOCX_CONTENT_TYPE, "image/*"];

/**
 * Narrowing the picker to one shop's listing.
 *
 * A shop says which artwork types its listing takes, and a client who picks a
 * PDF for a shop that prints from images only should find that out in the
 * picker, not after a 100 MB upload. `accept` is those MIME types; `check`
 * answers whether a chosen file is one of them, and `rejection` is the shop's
 * own words for what to send instead.
 */
export type FormatGuard = {
  accept: string[];
  check: (fileName: string, mimeType?: string | null) => boolean;
  rejection: (fileName: string, mimeType?: string | null) => string;
  accepted?: string;
};

export type ArtworkUploadController = {
  state: ArtworkUploadState;
  /** Open the file picker and upload whatever is chosen. */
  pick: () => Promise<void>;
  /** Send the same file again after a failure. */
  retry: () => Promise<void>;
  /** Abandon an in-flight transfer. */
  cancel: () => void;
  /** Bind a stored file to an order. Returns the updated order. */
  attachTo: (orderId: string, artworkRights?: api.ArtworkRightsBody | null) => Promise<api.Order>;
  /** Forget everything, e.g. after the request is sent. */
  reset: () => void;
  /** Adopt a file the order already holds, without re-uploading. */
  adopt: (fileId: string, fileName: string) => void;
};

export function useArtworkUpload(
  initial?: {
    fileId?: string | null;
    fileName?: string | null;
  },
  guard?: FormatGuard,
): ArtworkUploadController {
  const [state, setState] = useState<ArtworkUploadState>(() =>
    initial?.fileId
      ? {
          ...EMPTY_ARTWORK,
          phase: "stored",
          fileId: initial.fileId,
          fileName: normalizeFileName(initial.fileName),
        }
      : EMPTY_ARTWORK,
  );

  const handleRef = useRef<api.UploadHandle | null>(null);
  const lastAssetRef = useRef<PreparedAsset | null>(null);
  /** The idempotency key of the file in `lastAssetRef`, so Try again is the same request. */
  const uploadKeyRef = useRef<string | null>(null);
  /** Stored on GRIDGO but not attached: Try again attaches, it never sends the bytes again. */
  const attachFailedRef = useRef<{ fileId: string; fileName: string } | null>(null);
  const aliveRef = useRef(true);

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
      handleRef.current?.cancel();
    };
  }, []);

  /**
   * A file already on the line has an id and nothing else until we ask.
   *
   * Opening this screen from checkout (or after a refresh) used to leave the
   * card without a byte count, a format, or the file's own millimetres — so
   * every size check stood down. The storage record already has those facts.
   */
  useEffect(() => {
    const fileId = initial?.fileId;
    if (!fileId) return;
    let cancelled = false;
    void api
      .getFile(fileId)
      .then((file) => {
        if (cancelled || !aliveRef.current) return;
        setState((prev) => artworkStateFromStoredFile(file, prev));
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [initial?.fileId]);

  const send = useCallback(async (asset: PreparedAsset) => {
    if (lastAssetRef.current !== asset) uploadKeyRef.current = null;
    lastAssetRef.current = asset;
    attachFailedRef.current = null;
    setState({
      ...EMPTY_ARTWORK,
      phase: "sending",
      fileName: asset.name,
      progress: 0,
    });

    const handle = startUpload(asset, "artwork", (fraction) => {
      if (!aliveRef.current) return;
      setState((prev) => {
        if (prev.phase !== "sending") return prev;
        // Bytes delivered is not storage confirmed — hold at "saving" until
        // the server answers.
        if (fraction != null && fraction >= 1) {
          return { ...prev, phase: "saving", progress: 1 };
        }
        return { ...prev, progress: fraction };
      });
    }, { idempotencyKey: uploadKeyRef.current });
    uploadKeyRef.current = handle.key;
    handleRef.current = handle;

    try {
      const file = await handle.done;
      if (!aliveRef.current) return;
      // Stored, but not something GRIDGO can print from: never offered to a
      // line, because checkout would refuse it with the client at the till.
      const unusable = artworkCheckFailure(file.artworkCheck);
      if (unusable) {
        setState({
          ...EMPTY_ARTWORK,
          phase: "failed",
          fileName: file.originalFilename || asset.name,
          error: unusable,
          fileCheck: file.artworkCheck ?? null,
        });
        return;
      }
      setState({
        phase: "stored",
        fileName: file.originalFilename || asset.name,
        fileId: file.fileId,
        progress: 1,
        size: file.size,
        contentType: file.detectedContentType,
        detected: file.detected ?? null,
        error: null,
        fileCheck: file.artworkCheck ?? null,
      });
    } catch (error) {
      if (!aliveRef.current) return;
      const cancelled =
        error instanceof api.ApiError &&
        (error.body as { error?: string } | null)?.error === "upload_cancelled";
      if (cancelled) {
        setState(EMPTY_ARTWORK);
        return;
      }
      // Too big here or at GRIDGO: the same file would meet the same limit.
      const code = uploadErrorCode(error);
      const tooBig = isLocalRefusal(error) || code === "file_too_large" || code === api.UPLOAD_PROXY_TOO_LARGE;
      setState({
        ...EMPTY_ARTWORK,
        phase: "failed",
        fileName: asset.name,
        error: artworkErrorMessage(error),
        // A wrong kind of file is refused again however often it is sent:
        // the card offers another file, as it does for one refused here.
        refusal: tooBig ? "size" : wrongTypeRefusal(error) ? "format" : null,
      });
    } finally {
      handleRef.current = null;
    }
  }, []);

  const pick = useCallback(async () => {
    const DocumentPicker = getDocumentPickerNative();
    if (!DocumentPicker) {
      setState((prev) => ({
        ...prev,
        phase: "failed",
        error: FILE_PICKER_NEEDS_REBUILD,
      }));
      return;
    }
    let result: Awaited<ReturnType<typeof DocumentPicker.getDocumentAsync>>;
    try {
      result = await DocumentPicker.getDocumentAsync({
        // A listing's own formats when there is one; otherwise everything the
        // storage API can sniff, and the server decides.
        type: guard?.accept.length ? guard.accept : PICKER_TYPES,
        multiple: false,
        // Gives a URI the uploader can stream from on both platforms. The
        // bytes are copied on disk, never read into JavaScript.
        copyToCacheDirectory: true,
      });
    } catch {
      setState((prev) => ({
        ...prev,
        phase: "failed",
        error: "The file picker did not open. Try again, and check GRIDGO has access to your files.",
      }));
      return;
    }

    if (result.canceled) return;
    const asset = result.assets?.[0];
    if (!asset?.uri) {
      setState({
        ...EMPTY_ARTWORK,
        phase: "failed",
        error: "That file could not be read. Pick it again, or copy it into Files first.",
      });
      return;
    }

    const chosenName = normalizeFileName(asset.name);
    const file = "file" in asset ? (asset as { file?: Blob }).file : undefined;
    // Weighed before sending: a picker that leaves the size out is asked the file system.
    const size = await measureFileSize({ uri: asset.uri, size: asset.size, file });
    const refused = artworkPickRefusal({ name: chosenName, mimeType: asset.mimeType ?? null, size }, guard);
    if (refused) {
      setState({ ...EMPTY_ARTWORK, phase: "failed", fileName: chosenName, ...refused });
      return;
    }

    await send({ uri: asset.uri, name: chosenName, mimeType: asset.mimeType ?? null, file, size });
  }, [send, guard]);

  const retry = useCallback(async () => {
    const stored = attachFailedRef.current;
    if (stored) {
      // The bytes are already on GRIDGO: back to stored, and the job's own
      // button attaches it again. Sending the file twice helps nobody.
      attachFailedRef.current = null;
      setState((prev) => ({ ...prev, phase: "stored", fileId: stored.fileId, fileName: stored.fileName, error: null }));
      return;
    }
    const asset = lastAssetRef.current;
    if (!asset) {
      await pick();
      return;
    }
    await send(asset);
  }, [pick, send]);

  const cancel = useCallback(() => {
    handleRef.current?.cancel();
    handleRef.current = null;
  }, []);

  const attachTo = useCallback(
    /**
     * `artworkRights` is the client's per-order rights statement, recorded by
     * GRIDGO against this order (`docs/LEGAL_API.md`). Null only against an
     * API with no legal library.
     */
    async (orderId: string, artworkRights?: api.ArtworkRightsBody | null) => {
      const fileId = state.fileId;
      if (!fileId) {
        throw new Error(`Upload your artwork first. Accepted formats are ${ARTWORK_ACCEPTED}.`);
      }
      setState((prev) => ({ ...prev, phase: "attaching", error: null }));
      try {
        const { order, file } = await api.attachFileToOrder(fileId, orderId, artworkRights);
        if (aliveRef.current) {
          setState((prev) => ({
            ...prev,
            phase: "attached",
            fileName: file.originalFilename || prev.fileName,
            error: null,
          }));
        }
        return order;
      } catch (error) {
        if (aliveRef.current) {
          attachFailedRef.current = { fileId, fileName: state.fileName };
          setState((prev) => ({
            ...prev,
            phase: "failed",
            error: attachErrorMessage(error),
          }));
        }
        throw error;
      }
    },
    [state.fileId, state.fileName],
  );

  const reset = useCallback(() => {
    handleRef.current?.cancel();
    handleRef.current = null;
    lastAssetRef.current = null;
    uploadKeyRef.current = null;
    attachFailedRef.current = null;
    setState(EMPTY_ARTWORK);
  }, []);

  const adopt = useCallback((fileId: string, fileName: string) => {
    lastAssetRef.current = null;
    attachFailedRef.current = null;
    setState({
      ...EMPTY_ARTWORK,
      phase: "stored",
      fileId,
      fileName: normalizeFileName(fileName),
    });
  }, []);

  return { state, pick, retry, cancel, attachTo, reset, adopt };
}
