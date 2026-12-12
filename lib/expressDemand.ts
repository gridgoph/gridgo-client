import type { ExpressDemandBody, ExpressDemandJob, StoredFile } from "@/lib/api";
import { filePageCount, printedPages, type ExpressPrint } from "@/lib/express";
import { orderProduct } from "@/lib/expressPreview";

/**
 * Clients waiting (gridgo-api#583, piece C2): the one look a "Who prints it?"
 * visit sends, so a closed shop near the client can hear that someone wants
 * to print now. The job facts only (product, size, colour, quantity, pick up
 * or delivery) and the client's point: never a file, a name or an address.
 *
 * gridgo-api takes one job per look (`docs/EXPRESS_API.md#clients-waiting`):
 * the order's first print gives its size and colour, and the quantity counts
 * every print of the order (pages for documents, sheets for plans).
 */
export function demandJob(prints: ExpressPrint[], files: Pick<StoredFile, "fileId" | "detected" | "detectedContentType">[]): ExpressDemandJob | null {
  if (!prints.length) return null;
  const productType = orderProduct(prints);
  const counted = prints.map((print) => {
    const file = files.find((row) => row.fileId === print.fileId);
    const total = file ? filePageCount(file) : null;
    return total == null ? null : printedPages(total, print);
  });
  if (counted.some((pages) => pages == null)) return null;
  const quantity = (counted as number[]).reduce((sum, pages) => sum + pages, 0);
  if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > 100_000) return null;
  const first = prints.find((print) => print.product === productType) ?? prints[0];
  if (productType === "plans") {
    const whiteprint = first.planType === "whiteprint";
    return {
      productType,
      paper: first.planSize,
      planType: first.planType,
      colour: whiteprint ? (first.planColour === "colour" ? "colour" : "bw") : "blue",
      quantity,
    };
  }
  return { productType, paper: first.paper, colour: first.colour === "bw" ? "bw" : "colour", quantity };
}

/** The `POST /express/demand` body, or null while the job or the place is not known. */
export function demandBody(input: {
  prints: ExpressPrint[];
  files: Pick<StoredFile, "fileId" | "detected" | "detectedContentType">[];
  place: { lat: number; lng: number } | null;
  fulfilment: "pickup" | "delivery";
}): ExpressDemandBody | null {
  if (!input.place) return null;
  const job = demandJob(input.prints, input.files);
  if (!job) return null;
  return { location: { lat: input.place.lat, lng: input.place.lng }, fulfillmentMode: input.fulfilment, job };
}
