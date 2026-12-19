import type { StoredFile } from "@/lib/api";
import type { ExpressProduct } from "@/lib/express";

/**
 * GRIDGO's answer when a shop's listing does not take the type of a file on
 * the order (`409 artwork_file_format_not_accepted` from `POST /express/drafts`).
 * A PNG on a Documents order read "This shop can't be knocked right now"
 * (Redmi check, 19 Dec 2026): true, and no help. The line names the file's
 * type and the types the service prints instead.
 */
export const FILE_FORMAT_NOT_ACCEPTED = "artwork_file_format_not_accepted";

type Kind = "pdf" | "word" | "photo";
type FileLike = Pick<StoredFile, "fileId" | "detectedContentType">;

/** What each Express service prints, as its Files step says it ("PDF, Word or photos"). */
const SERVICE_KINDS: Record<ExpressProduct, Kind[]> = {
  documents: ["pdf", "word", "photo"],
  plans: ["pdf", "photo"],
};

const KIND_WORDS: Record<Kind, string> = { pdf: "a PDF", word: "a Word file", photo: "a photo" };

/** The type as a client names it, and the kind of file it is; null for one GRIDGO could not read. */
function fileType(contentType: string | null | undefined): { name: string; kind: Kind } | null {
  switch (contentType) {
    case "application/pdf":
      return { name: "PDF", kind: "pdf" };
    case "application/msword":
    case "application/vnd.openxmlformats-officedocument.wordprocessingml.document":
      return { name: "Word", kind: "word" };
    case "image/png":
      return { name: "PNG", kind: "photo" };
    case "image/jpeg":
      return { name: "JPG", kind: "photo" };
    case "image/webp":
      return { name: "WebP", kind: "photo" };
    default:
      return null;
  }
}

function list(words: string[]): string {
  return words.length > 1 ? `${words.slice(0, -1).join(", ")} or ${words[words.length - 1]}` : words[0];
}

/** The refused file: the one GRIDGO named, or the order's only file. */
export function refusedFile<T extends FileLike>(files: readonly T[], fileId: unknown): T | null {
  return files.find((file) => file.fileId === fileId) ?? (files.length === 1 ? files[0] : null);
}

/**
 * "This shop doesn't take PNG files. Add a PDF or a Word file instead, or try another shop."
 *
 * The types offered are the service's own, less the refused file's kind: a
 * shop that turned a PNG down is not promised another photo. `shop` is false
 * where no one shop was asked (GRIDGO picks the printer).
 */
export function fileFormatRefusalLine(input: {
  product: ExpressProduct | null | undefined;
  file?: Pick<StoredFile, "detectedContentType"> | null;
  shop?: boolean;
}): string {
  const type = fileType(input.file?.detectedContentType);
  const kinds = SERVICE_KINDS[input.product ?? "documents"] ?? SERVICE_KINDS.documents;
  const others = kinds.filter((kind) => kind !== type?.kind);
  const instead = `Add ${list((others.length ? others : kinds).map((kind) => KIND_WORDS[kind]))} instead`;
  const what = type ? `${type.name} files` : "that type of file";
  return input.shop === false
    ? `This order can't take ${what}. ${instead}.`
    : `This shop doesn't take ${what}. ${instead}, or try another shop.`;
}
