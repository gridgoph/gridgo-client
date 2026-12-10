import type { AcceptedFormat, ArtworkLink, ExpressDraftFile, PlatformSettings, ProductionItem } from "@/lib/api";
import { attachmentLinks } from "@/lib/artworkAttachments";

/**
 * Design links on an Express order: a Canva, Google Drive, Dropbox or
 * WeTransfer link sent beside the files.
 *
 * Express prices each file by its pages, and a link has no page count GRIDGO
 * can read, so a link goes with a file and never instead of one. The file is
 * what is priced and printed; the link reaches the shop with it.
 *
 * The contract (gridgo-api, pending): `POST /express/drafts` takes
 * `files[].artworkLinks` in the cart line's own shape, and `GET /settings`
 * says `expressDesignLinks: true` once it does. A GRIDGO without the flag
 * ignores unknown fields, so a link sent to it would be dropped without a
 * word: the Files step offers links only when the flag is there.
 *
 * Everything else is the regular artwork step's: the same check, the same
 * wording for a private or missing link (`lib/designLink.ts`).
 */

function linkFormat(code: string, displayName: string): AcceptedFormat {
  return { code, displayName, inputKind: "url", extensions: [], mimeTypes: [], active: true };
}

/** Every link format GRIDGO keeps, as a listing that takes them all would name them. */
export const EXPRESS_LINK_FORMATS: AcceptedFormat[] = [
  linkFormat("canva_link", "Canva link"),
  linkFormat("google_drive", "Google Drive"),
  linkFormat("dropbox", "Dropbox"),
  linkFormat("we_transfer", "WeTransfer"),
  linkFormat("other_link", "Other link"),
];

/** At most this many links on one Express order. */
export const EXPRESS_MAX_LINKS = 5;

/** The field's key in `store/designLink.ts`: Express has no cart line until it is drafted. */
export const EXPRESS_LINK_FIELD = "express";

/** Whether this GRIDGO keeps design links on an Express order. */
export function expressLinksOffered(settings: Pick<PlatformSettings, "expressDesignLinks"> | null | undefined): boolean {
  return settings?.expressDesignLinks === true;
}

/** The draft's files with the order's links on the first file, which every Express draft has. */
export function withExpressLinks(files: ExpressDraftFile[], links: ArtworkLink[]): ExpressDraftFile[] {
  if (!links.length || !files.length) return files;
  const [first, ...rest] = files;
  return [{ ...first, artworkLinks: links.map((link) => ({ ...link })) }, ...rest];
}

/**
 * The links that went with a placed Express order, as GRIDGO projects them
 * on its items (`productionItems[].artworkLinks`), each once. An older
 * GRIDGO sends none.
 */
export function expressOrderLinks(order: { productionItems?: Pick<ProductionItem, "artworkLinks" | "artworkAttachments">[] | null }): ArtworkLink[] {
  const seen = new Set<string>();
  const links: ArtworkLink[] = [];
  for (const item of order.productionItems ?? []) {
    const held = item.artworkAttachments?.length ? attachmentLinks(item.artworkAttachments) : (item.artworkLinks ?? []);
    for (const link of held) {
      if (seen.has(link.url)) continue;
      seen.add(link.url);
      links.push({ formatCode: link.formatCode, url: link.url });
    }
  }
  return links;
}

/**
 * Asking a shop for its price sends the files only: GRIDGO keeps no design
 * link on a price request. A3 and plans are priced by the shop, so their
 * Files step says so instead of offering a link that would be dropped.
 */
export const EXPRESS_LINK_LISTED_PRICE_ONLY =
  "A design link can be added to orders with a listed price. For A3 and plans, the shop prices your files.";

/** On an Ask price card, while links are on the order. */
export const EXPRESS_LINK_NOT_ASKED = "Your design link is not sent with a price request. The shop gets your files.";

/** Said under the buttons while links are on the order and no file is. */
export const EXPRESS_LINK_NEEDS_FILE =
  "Add the file too. GRIDGO counts the pages from the file; the link goes to the shop with it.";

/** Said under the buttons when links are offered and nothing is on the order yet. */
export const EXPRESS_LINK_HINT = "Design on Canva or Drive? Add the file, and paste the link too.";
