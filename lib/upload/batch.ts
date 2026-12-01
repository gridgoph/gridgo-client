/**
 * Several photos for one message or report, sent the way a chat needs them.
 *
 * - Two at a time rather than one after another: most of an upload's time is
 *   GRIDGO checking the file, and two checks overlap.
 * - A photo GRIDGO already stored is never sent again. If the message itself
 *   fails, Send again reuses the stored ids; only the photos that failed go
 *   back on the line, with their own idempotency keys.
 */

import type { UploadAsset } from "@/lib/api";
import type { PreparedAsset } from "@/lib/upload/compress";
import { startUpload } from "@/lib/upload/send";

/** `purpose|uri` → GRIDGO's file id, for this run of the app. */
const storedIds = new Map<string, string>();
/** `purpose|uri` → the idempotency key it was last sent with. */
const sentKeys = new Map<string, string>();

const entry = (purpose: string, asset: UploadAsset) => `${purpose}|${asset.uri}`;

/** At most this many files on the line at once. */
export const UPLOAD_CONCURRENCY = 2;

/**
 * Upload every asset (or reuse its stored id) and resolve the ids in the
 * order given. Rejects with the first failure, after every transfer settled,
 * so the ones that did land are remembered for the retry.
 */
export async function uploadAll(assets: readonly PreparedAsset[], purpose: string): Promise<string[]> {
  const ids: (string | null)[] = assets.map((asset) => storedIds.get(entry(purpose, asset)) ?? null);
  const queue = assets.map((asset, index) => ({ asset, index })).filter(({ index }) => !ids[index]);
  let failure: unknown = null;

  const worker = async () => {
    for (let next = queue.shift(); next; next = queue.shift()) {
      const name = entry(purpose, next.asset);
      try {
        const handle = startUpload(next.asset, purpose, undefined, { idempotencyKey: sentKeys.get(name) });
        sentKeys.set(name, handle.key);
        const file = await handle.done;
        storedIds.set(name, file.fileId);
        sentKeys.delete(name);
        ids[next.index] = file.fileId;
      } catch (error) {
        failure ??= error;
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(UPLOAD_CONCURRENCY, queue.length) }, worker));
  if (failure) throw failure;
  return ids as string[];
}

/** The message went: those photos are spent, and a new pick of the same file is a new upload. */
export function forgetUploads(assets: readonly UploadAsset[], purpose: string): void {
  for (const asset of assets) {
    storedIds.delete(entry(purpose, asset));
    sentKeys.delete(entry(purpose, asset));
  }
}
