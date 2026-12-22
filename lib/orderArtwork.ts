import type { Order, StoredFile } from "@/lib/api";
import { cleanLabel, lineAttachments } from "@/lib/artworkAttachments";
import { isWordDocument } from "@/lib/artworkUpload";
import { PAPER_OPTIONS } from "@/lib/express";
import { printForFile } from "@/lib/productionSpecs";

export type ArtworkReference = {
  fileId: string;
  kind: "artwork" | "mockup";
  itemName?: string;
  /** A client label takes precedence over the position of a prepared Express file. */
  label?: string;
};

/** Only production artwork/reference pictures; never receipts or private evidence. */
export function orderArtwork(order: Pick<Order, "artworkFileIds" | "mockupFileIds" | "productionItems" | "expressOrder">): ArtworkReference[] {
  const files: ArtworkReference[] = [];
  const seen = new Set<string>();
  function add(fileId: string | null | undefined, kind: ArtworkReference["kind"], itemName?: string, label?: string) {
    if (!fileId || seen.has(fileId)) return;
    seen.add(fileId);
    const named = cleanLabel(label);
    files.push({ fileId, kind, ...(itemName ? { itemName } : {}), ...(named ? { label: named } : {}) });
  }
  // Each item's files in the client's own order, labels kept (gridgo-api#243).
  const items = order.productionItems ?? [];
  for (const [index, item] of items.entries()) {
    for (const entry of lineAttachments(item)) {
      if (entry.kind !== "file") continue;
      // Prepared PDFs share the same download name. Tie them to the numbered
      // specification using the actual file, never the order of printSettings.
      const print = items.length > 1 ? printForFile(order.expressOrder?.printSettings, entry.fileId) : undefined;
      const paper = print && PAPER_OPTIONS.find((option) => option.value === print.paper)?.label;
      const fallback = print ? [`File ${index + 1}`, paper].filter(Boolean).join(" · ") : undefined;
      add(entry.fileId, "artwork", item.itemName, cleanLabel(entry.label) ?? fallback);
    }
    add(item.mockupFileId, "mockup", item.itemName);
  }
  for (const id of order.artworkFileIds ?? []) add(id, "artwork");
  for (const id of order.mockupFileIds ?? []) add(id, "mockup");
  return files;
}

export function isArtworkImage(file: Pick<StoredFile, "detectedContentType">): boolean {
  return ["image/jpeg", "image/png", "image/webp"].includes(file.detectedContentType.toLowerCase().split(";")[0].trim());
}

/** Deleted early or by retention: the record stays, the bytes are gone. */
export function isArtworkRemoved(file: Pick<StoredFile, "state">): boolean {
  return file.state === "deleted" || file.state === "delete_pending";
}

/**
 * Whether this file is the order's own artwork (or mockup). A client's copy of
 * a reference carries no `field`, so the order id and the purpose decide; the
 * slot is only checked where the API sends it.
 */
export function isOrderArtwork(file: StoredFile, orderId: string, kind: ArtworkReference["kind"]): boolean {
  return file.purpose === kind && (file.state === "ready" || isArtworkRemoved(file)) && file.references.some((ref) =>
    ref.type === "order" && ref.id === orderId && (ref.field === undefined ||
    ref.field === `${kind}FileIds` || (ref.field.startsWith("line:") && ref.field.endsWith(`:${kind}`))),
  );
}

export function describeArtwork(file: StoredFile): string {
  const mime = file.detectedContentType.toLowerCase();
  const type = mime === "application/pdf" ? "PDF" : mime === "image/vnd.adobe.photoshop" ? "Photoshop file"
    : isWordDocument(mime) ? "Word document" : mime.split("/")[1]?.toUpperCase() || "File";
  const size = file.size >= 1048576 ? `${(file.size / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(file.size / 1024))} KB`;
  return `${type} · ${size}`;
}

/** Check metadata before requesting any bytes; document previews stay documents. */
export async function readOrderArtwork(reference: ArtworkReference, orderId: string, reader: {
  getFile: (id: string) => Promise<StoredFile>;
  getDownloadUrl: (id: string) => Promise<{ url: string }>;
}): Promise<{ file: StoredFile; previewUrl: string | null }> {
  const file = await reader.getFile(reference.fileId);
  if (file.fileId !== reference.fileId || !isOrderArtwork(file, orderId, reference.kind)) {
    throw new Error("not_production_artwork");
  }
  // A removed file has no bytes to sign; its row says so instead.
  const link = isArtworkImage(file) && !isArtworkRemoved(file) ? await reader.getDownloadUrl(reference.fileId) : null;
  return { file, previewUrl: link?.url ?? null };
}
