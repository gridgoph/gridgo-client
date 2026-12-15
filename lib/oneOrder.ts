import { request, type BigOrderTrigger, type PlatformSettings, type StoredFile } from "@/lib/api";
import { availableOptions, minimumQuantity } from "@/lib/serviceOptions";
import { orderedQuantity, positive, type Job, type PrintService } from "@/lib/serviceOrder";
import { jobBody, type PendingRequest } from "@/lib/serviceOrderApi";

export const oneBase = "/me/one-order-flow";
export const oneOrderOn = (settings?: Pick<PlatformSettings, "oneOrderFlow"> | null) =>
  settings?.oneOrderFlow?.enabled === true;

export function oneServices(category: string, query = "", signal?: AbortSignal) {
  const search = query.trim() ? "q=" + encodeURIComponent(query.trim()) : "categoryCode=" + encodeURIComponent(category);
  return request<{ services: PrintService[]; requests: PendingRequest[] }>(oneBase + "/services?" + search, { signal });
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

export function readyForCalendar(job: Job) {
  if (!orderedQuantity(job) || (job.service.serviceId === "ap_shirts" && !job.sizeCounts)) return false;
  if (job.service.measureUnit && (!job.measurement || !positive(job.measurement.width) || !positive(job.measurement.height))) return false;
  if (job.sizeCounts && Object.values(job.sizeCounts).reduce((sum, n) => sum + n, 0) !== job.quantity) return false;
  return !sizeChanges(job).some(change => !change.kept);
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
