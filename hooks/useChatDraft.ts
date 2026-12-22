import { useRef, useState } from "react";

import type { UploadAsset } from "@/lib/api";
import { addChatPhotos, SUPPORT_CHAT_IMAGE_TYPES } from "@/lib/chatImages";
import { getDocumentPickerNative } from "@/lib/nativeModules";
import { addShopChatFiles, SHOP_CHAT_ATTACHMENT_PURPOSE, SHOP_CHAT_ATTACHMENT_TYPES } from "@/lib/shopChat";
import { forgetUploads, uploadAll } from "@/lib/upload/batch";

/** Keep the draft and any uploaded ids until a post succeeds or the user removes the attachments. */
export function useChatDraft(purpose: string, initialText = "") {
  const [draft, setDraft] = useState(initialText);
  const [pending, setPending] = useState<UploadAsset[]>([]);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const busy = useRef(false);

  function clearPending() {
    forgetUploads(pending, purpose);
    setPending([]);
    setSendError(null);
  }

  async function attach() {
    if (busy.current) return;
    busy.current = true;
    try {
      const picker = getDocumentPickerNative();
      if (!picker) {
        setSendError("Attachments aren’t available here. You can still send a message.");
        return;
      }
      const shop = purpose === SHOP_CHAT_ATTACHMENT_PURPOSE;
      const picked = await picker.getDocumentAsync({
        type: shop ? [...SHOP_CHAT_ATTACHMENT_TYPES] : [...SUPPORT_CHAT_IMAGE_TYPES],
        copyToCacheDirectory: true,
        multiple: true,
      });
      if (picked.canceled || !picked.assets?.length) return;
      const added = shop
        ? addShopChatFiles(pending, picked.assets, (asset) => asset)
        : addChatPhotos(pending, picked.assets, (asset) => asset);
      if (!added.ok) {
        setSendError(added.error);
        return;
      }
      setSendError(null);
      setPending(added.pending);
    } catch {
      setSendError("Couldn’t open your files. Try again.");
    } finally {
      busy.current = false;
    }
  }

  async function send(
    post: (body: string, fileIds: string[]) => Promise<void>,
    messageForError: (error: unknown) => string,
  ) {
    const body = draft.trim();
    // Both the keyboard and Send can submit in the same render.
    if (busy.current || (!body && !pending.length)) return;
    busy.current = true;
    setSending(true);
    setSendError(null);
    try {
      const fileIds = await uploadAll(pending, purpose);
      await post(body, fileIds);
      clearPending();
      setDraft("");
    } catch (error) {
      setSendError(messageForError(error));
    } finally {
      busy.current = false;
      setSending(false);
    }
  }

  return { draft, setDraft, pending, clearPending, sending, sendError, attach, send };
}
