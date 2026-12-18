import type { Order, ProductionPhoto } from "@/lib/api";
import type { HistoryRow } from "@/lib/orderHistory";

export const PACKED_UPDATE = "Your order is packed and waiting for the rider.";

export function packingPhotos(
  order: Pick<Order, "packingProgress">,
): ProductionPhoto[] {
  const photos = order.packingProgress?.photos;
  if (!Array.isArray(photos)) return [];
  return photos.filter(
    (photo) => photo && typeof photo.fileId === "string" && photo.fileId,
  );
}

/** A photo is its own update, even though attaching it never changes order state. */
export function withPackingUpdates(
  rows: HistoryRow[],
  photos: ProductionPhoto[],
): HistoryRow[] {
  if (!photos.length) return rows;
  // Photos go first so that, on an equal time, the order's own step sorts after the photo
  // and leads: a completed order whose packing photo carries the completion's timestamp
  // reads "Order completed", not "packed and waiting for the rider" (Astra,
  // dev-finished-20261218). The photo keeps its place in the history. The sort is stable.
  return [
    ...photos.map((photo): HistoryRow => ({
      key: `packing:${photo.fileId}`,
      at: photo.at ?? "",
      state: "packing_photo",
      title: PACKED_UPDATE,
      actor: null,
    })),
    ...rows,
  ].sort((a, b) => (Date.parse(a.at) || 0) - (Date.parse(b.at) || 0));
}
