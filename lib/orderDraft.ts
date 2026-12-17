import { ApiError, getFile, type StoredFile } from "@/lib/api";
import { artworkCheckFailure } from "@/lib/artworkUpload";
import { expressFileProblem } from "@/lib/express";
import { calendarProblem, canChoose, newJob, oneServices, type Timing } from "@/lib/oneOrder";
import { serverNow } from "@/lib/serverClock";
import { availableOptions, minimumQuantity } from "@/lib/serviceOptions";
import type { Artwork, Job, PrintService } from "@/lib/serviceOrder";
import type { OrderDraft } from "@/store/orderResume";

/** What a job keeps between visits. See `store/orderResume.ts` for what never is. */
export function draftOf(job: Job, step: OrderDraft["step"], rest: Omit<OrderDraft, "product" | "name" | "step" | "specs" | "quantity" | "fileIds">): OrderDraft {
  return {
    ...rest,
    step,
    product: job.service.serviceId,
    name: job.service.name,
    specs: job.specs,
    quantity: job.quantity,
    measurement: job.measurement,
    sizeCounts: job.sizeCounts,
    fileIds: job.files.map(({ file }) => file.fileId),
    sizeOverrideFileIds: job.sizeOverrideFileIds,
    // Still missing after one reload is still missing after the next.
    hadLinks: rest.hadLinks || job.links.length > 0 || undefined,
    hadNotes: rest.hadNotes || !!job.specialInstructions?.trim() || undefined,
  };
}

/** A draft that only names the product and its files, for an order started elsewhere. */
export function startingDraft(product: { category: string; product: string; name: string }, fileIds: string[]): OrderDraft {
  return { ...product, step: "files", specs: {}, quantity: 0, fileIds };
}

async function findProduct({ category, q, product, name }: OrderDraft): Promise<PrintService | undefined> {
  const known = (services: PrintService[]) => services.find((s) => s.serviceId === product && canChoose(s));
  const { services } = await oneServices(category, q);
  return known(services) ?? known((await oneServices("", name)).services);
}

/** Null when GRIDGO no longer has the file or can't print from it. A failed read throws. */
async function readArtwork(id: string, service: PrintService): Promise<Artwork | null> {
  let file: StoredFile;
  try {
    file = await getFile(id);
  } catch (error) {
    if (error instanceof ApiError && (error.status === 404 || error.status === 410)) return null;
    throw error;
  }
  if (file.state !== "ready" || artworkCheckFailure(file.artworkCheck) || (service.express && expressFileProblem(file))) return null;
  const format = service.formats.find((f) => f.active && f.inputKind === "file" && f.mimeTypes.includes(file.detectedContentType));
  return format ? { file, formatCode: format.code } : null;
}

function manilaToday() {
  return new Date(serverNow().getTime() + 8 * 3600000).toISOString().slice(0, 10);
}

/** What the client had typed that is never kept, and is asked for again. */
export type Lost = { links?: boolean; notes?: boolean };
export type RestoredOrder = { job: Job; step: OrderDraft["step"]; timing?: Timing; notice: string; lost: Lost };

/**
 * Rebuild a kept draft from GRIDGO's current answers. Prices and days are
 * never restored: Preview and Printer ask for them again. Notes and links were
 * not kept, so the client returns to the step where each can be typed again.
 * Null when the product can't be ordered any more.
 */
export async function restoreDraft(draft: OrderDraft): Promise<RestoredOrder | null> {
  const service = await findProduct(draft);
  if (!service) return null;
  const read = await Promise.all(draft.fileIds.map((id) => readArtwork(id, service)));
  const files = read.filter((item) => item !== null);
  const gone = read.length - files.length;

  const blank = newJob(service);
  const specs = { ...blank.specs };
  let changed = false;
  for (const [key, value] of Object.entries(draft.specs)) {
    const control = service.controls.find((c) => c.key === key);
    if (control && availableOptions(control).some((o) => o.id === value)) specs[key] = value;
    else changed = true;
  }
  const least = minimumQuantity({ service, specs });
  const countable = draft.quantity >= least && draft.quantity % service.quantityStep === 0;
  const job: Job = {
    ...blank,
    specs,
    files,
    quantity: countable ? draft.quantity : least,
    ...(service.measureUnit && draft.measurement ? { measurement: draft.measurement } : {}),
    ...(draft.sizeCounts && countable ? { sizeCounts: draft.sizeCounts } : {}),
    sizeOverrideFileIds: draft.sizeOverrideFileIds?.filter((id) => files.some(({ file }) => file.fileId === id)),
  };

  const passed = draft.timing?.mode === "dated" && draft.timing.date < manilaToday();
  let step = draft.step;
  if (step === "map" && (draft.hadNotes || changed || passed || !countable || calendarProblem(job))) step = "preview";
  if (gone || draft.uploading || draft.hadLinks || !files.length) step = "files";

  const notice = [
    draft.uploading && "Your last file didn’t finish uploading. Add it again.",
    gone && (gone === 1 ? "One file is no longer available. Add it again." : gone + " files are no longer available. Add them again."),
  ].filter(Boolean).join(" ");
  return { job, step, timing: passed ? { mode: "dated", date: "" } : draft.timing, notice,
    lost: { links: draft.hadLinks, notes: draft.hadNotes } };
}
