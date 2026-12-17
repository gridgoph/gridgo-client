import { flowRequest } from "@/lib/oneFlowRequest";
import { type BigOrderTrigger, type PlatformSettings, type StoredFile } from "@/lib/api";
import { availableOptions, minimumQuantity } from "@/lib/serviceOptions";
import { orderedQuantity, orderFlowOn, positive, type Job, type PrintService } from "@/lib/serviceOrder";
import { jobBody, type PendingRequest } from "@/lib/serviceOrderApi";

export const oneBase = "/me/one-order-flow";
export const oneOrderOn = (settings?: Pick<PlatformSettings, "oneOrderFlow"> | null) =>
  settings?.oneOrderFlow?.enabled === true;
type Flows = Pick<PlatformSettings, "oneOrderFlow" | "newOrderFlow" | "bigOrders"> | null;
/** Big orders go to Operations from either flow. */
export const bigOrdersOn = (settings?: Flows) =>
  settings?.bigOrders?.enabled === true && (oneOrderOn(settings) || orderFlowOn(settings));
/** Whether requests of the 5 December flow open: its own switch, or big orders sent from this one. */
export const agreedRequestsOn = (settings?: Flows) => orderFlowOn(settings) || bigOrdersOn(settings);

const DOCUMENTS = { category: "document_publication", product: "ap_document_printing" };
const PLANS = { category: "specialized_prototyping", product: "ap_plans" };

/** Where a product starts in the one flow: on its files when its service is known, else on its category. */
export function oneStart(category: string, subcategory?: string | null, plan = false): { category: string; product?: string } {
  if (plan || subcategory === "blueprint_cad_plotting") return PLANS;
  if (subcategory === "document_printing") return DOCUMENTS;
  return { category };
}
export function oneStartHref(category: string, subcategory?: string | null, plan = false) {
  return { pathname: "/services" as const, params: oneStart(category, subcategory, plan) };
}
export const documentsHref = () => oneStartHref(DOCUMENTS.category, "document_printing");

export function oneServices(category: string, query = "", signal?: AbortSignal) {
  const search = query.trim() ? "q=" + encodeURIComponent(query.trim()) : "categoryCode=" + encodeURIComponent(category);
  return flowRequest<{ services: PrintService[]; requests: PendingRequest[] }>(oneBase + "/services?" + search, { signal });
}

// Area listings have no public starting rate. A job quote is required.
export function canChoose(service: PrintService) {
  return service.status === "open" && positive(service.quantityStep) &&
    service.formats.some(f => f.active && f.inputKind === "file") &&
    service.controls.every(c => c.optional || availableOptions(c).length > 0);
}

export function newJob(service: PrintService, box?: string): Job {
  const specs = Object.fromEntries(service.controls.filter(c => !c.optional).map(c => [c.key, availableOptions(c)[0].id]));
  if (box && service.controls.some(c => c.key === "box" && availableOptions(c).some(o => o.id === box))) specs.box = box;
  return { service, specs, quantity: minimumQuantity({ service, specs }), files: [], links: [] };
}

export type Unit = NonNullable<PrintService["measureUnit"]>;
export type Size = NonNullable<Job["measurement"]>;
const scale = { mm: 1, cm: 10, m: 1000, in: 25.4, ft: 304.8 };

export function fileSize(file: StoredFile, unit: Unit): Size | null {
  const d = file.detected;
  if (!d?.printSize || !d.widthMilli || !d.heightMilli || d.pageEnvelope?.mixed) return null;
  const width = Math.round(d.widthMilli / scale[unit]);
  const height = Math.round(d.heightMilli / scale[unit]);
  return positive(width) && positive(height) ? { width, height } : null;
}

export function sizeLabel({ width, height }: Size, unit: Unit) {
  return width / 1000 + " × " + height / 1000 + " " + unit;
}

export function sizeChanges(job: Job) {
  const unit = job.service.measureUnit;
  const to = job.measurement;
  if (!unit || !to) return [];
  return job.files.flatMap(({ file }) => {
    const from = fileSize(file, unit);
    if (!from || (from.width === to.width && from.height === to.height)) return [];
    const shape = Math.abs(from.width * to.height - from.height * to.width) > Math.max(from.width, from.height, to.width, to.height);
    const warning = shape ? "changes its shape, so your design will be stretched and distorted."
      : to.width > from.width ? "enlarges it, so it may look blurry or pixelated." : "makes the design smaller.";
    return [{ file, from, to, unit, warning, kept: job.sizeOverrideFileIds?.includes(file.fileId) === true }];
  });
}

// Keep applies only to the exact artwork and measurement the client reviewed.
export function reviseJob(previous: Job, next: Job): Job {
  if (previous.files === next.files && previous.measurement === next.measurement) return next;
  const unit = next.service.measureUnit;
  const detected = unit && next.files.map(({ file }) => fileSize(file, unit)).find(Boolean);
  return { ...next, measurement: next.measurement ?? detected ?? undefined, sizeOverrideFileIds: [] };
}

export function calendarProblem(job: Job) {
  if (job.service.serviceId === "ap_shirts" && (!job.sizeCounts || !job.quantity)) return "Add how many of each size.";
  if (job.service.measureUnit && (!job.measurement || !positive(job.measurement.width) || !positive(job.measurement.height)))
    return "Choose a print size.";
  if (job.sizeCounts && Object.values(job.sizeCounts).reduce((sum, n) => sum + n, 0) !== job.quantity)
    return "Check how many of each size.";
  if (!orderedQuantity(job)) return "Check the quantity and the file’s page count.";
  if (sizeChanges(job).some(change => !change.kept)) return "Choose the file size or confirm your print size.";
  return "";
}

export function readyForCalendar(job: Job) {
  return !calendarProblem(job);
}

export function oneBody(job: Job) {
  const { measurement, sizeOverrideFileIds, specialInstructions, sizeCounts } = job;
  return { ...jobBody(job), measurement, sizeOverrideFileIds, specialInstructions: specialInstructions?.trim() || undefined, sizeCounts };
}

export type Timing = { mode: "now" } | { mode: "dated"; date: string };
export type Day = {
  day: string;
  status: "past" | "closed" | "not_possible" | "rush" | "secured";
  priceMinor: number | null;
  readyBy: string | null;
};
export type Dates = { earliestDay: string | null; earliestSecuredDay: string | null };
export type FinishingPrice = { controlKey: string; optionId: string; fromMinor: number | null };
export type Calendar = Dates & { finishingPrices?: FinishingPrice[] | null; today: string; days: Day[]; expressAvailable: boolean };
export type Admin = { target: "admin"; triggers: BigOrderTrigger[] };

export function selectable(day?: Day): day is Day & { priceMinor: number; readyBy: string } {
  return !!day && (day.status === "secured" || day.status === "rush") &&
    positive(day.priceMinor ?? 0) && !!day.readyBy && Number.isFinite(Date.parse(day.readyBy));
}

export function fortnight(calendar: Calendar, focus: string) {
  const date = Date.parse(focus);
  const start = date - ((new Date(date).getUTCDay() + 6) % 7) * 86400000;
  return Array.from({ length: 14 }, (_, i): Day => {
    const day = new Date(start + i * 86400000).toISOString().slice(0, 10);
    return calendar.days.find(d => d.day === day) ??
      { day, status: day < calendar.today ? "past" : "not_possible", readyBy: null, priceMinor: null };
  });
}

export function suggestedDate(dates: Dates) {
  return dates.earliestSecuredDay || dates.earliestDay || "";
}

export function previewTiming(choice?: Timing, calendar?: Calendar): Timing {
  if (choice) return choice;
  return calendar?.expressAvailable === false ? { mode: "dated", date: suggestedDate(calendar) } : { mode: "now" };
}

export function sameProduct(job: Job | null, service: PrintService, box?: string) {
  return job?.service.serviceId === service.serviceId && (!box || job.specs.box === box);
}

export function isListing(job: Job) {
  return job.service.serviceId.startsWith("listing_");
}

// A listing is a display group. The one product in this quote triggers its
// own subcategory’s limit, whose service ID differs from the group ID.
export function adminTrigger(job: Job, admin?: Admin) {
  if (!admin) return;
  if (!isListing(job)) return admin.triggers.find(t => t.serviceId === job.service.serviceId);
  const [hit] = admin.triggers;
  if (admin.triggers.length === 1 && hit.orderedQuantity === orderedQuantity(job)) return hit;
}

export function listingDetails(job: Job) {
  const { measurement, sizeOverrideFileIds, specialInstructions } = job;
  return {
    measurement: measurement && { ...measurement, unit: job.service.measureUnit },
    sizeOverrideFileIds,
    specialInstructions: specialInstructions?.trim() || undefined,
  };
}

// Keep Admin’s visible description within 300 characters. Only listing
// requests also accept structured Preview dimensions and finishing options.
export function adminReview(job: Job, description: string) {
  const counts = Object.entries(job.sizeCounts ?? {}).filter(([, n]) => n > 0);
  const details = [
    counts.map(([size, n]) => size + " × " + n).join(", "),
    job.measurement && job.service.measureUnit && sizeLabel(job.measurement, job.service.measureUnit),
    job.sizeOverrideFileIds?.length && "Keep the chosen print size",
    job.specialInstructions?.trim(),
  ].filter(Boolean).join("\n");
  const need = [description.trim(), details].filter(Boolean).join("\n");
  const unsupported = job.service.controls.filter(c => c.key.startsWith("option_") && job.specs[c.key]);
  let problem = "";
  if (isListing(job)) problem = calendarProblem(job);
  else if (job.service.measureUnit || job.sizeOverrideFileIds?.length)
    problem = "GRIDGO can’t receive custom measurements for this product yet. Return to Preview to lower the quantity.";
  else if (unsupported.length)
    problem = "GRIDGO can’t receive these big order options yet: " + unsupported.map(c => c.label).join(", ") + ". Change them in Preview.";
  else if (job.sizeCounts && counts.reduce((sum, [, n]) => sum + n, 0) !== job.quantity)
    problem = "Return to Preview to change the quantity for each size.";
  if (!problem && [...need].length > 300)
    problem = "Shorten the description or notes to fit 300 characters in total.";
  return { need, details, problem };
}
