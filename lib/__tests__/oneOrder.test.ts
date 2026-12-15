import * as api from "@/lib/api";
import { canChoose, fileSize, fortnight, newJob, oneBody, oneOrderOn, oneServices, readyForCalendar, reviseJob, selectable, sizeChanges, type Calendar } from "@/lib/oneOrder";
import { file, job, service } from "@/test/serviceOrder";

const artwork = { ...file, detected: { ...file.detected!, widthMilli: 609600, heightMilli: 914400,
  printSize: { widthFeet: 2, heightFeet: 3, widthInches: 24, heightInches: 36 } } };
const sized = { ...job, service: { ...service, measureUnit: "ft" as const }, files: [{ file: artwork, formatCode: "pdf" }] };

afterEach(() => jest.restoreAllMocks());

it("needs a live explicit opt-in", () => {
  expect([null, {}, { oneOrderFlow: { enabled: false } }, { oneOrderFlow: { enabled: true } }].map(oneOrderOn)).toEqual([false, false, false, true]);
});

it("uses cross-category search and preserves opaque options without optional defaults or invented rates", async () => {
  const read = jest.spyOn(api, "request").mockResolvedValue({ services: [], requests: [] });
  await oneServices("marketing_collateral", "foam board");
  expect(read).toHaveBeenCalledWith("/me/one-order-flow/services?q=foam%20board", expect.anything());
  const board = { ...service, rates: [], controls: [
    { key: "box", label: "Product", options: [{ id: "opaque", label: "Sintra" }] },
    { key: "finish", label: "Finish", optional: true, options: [{ id: "x", label: "Easel" }] },
  ] };
  expect(canChoose(board)).toBe(true);
  expect(oneBody(newJob(board)).specs).toEqual({ box: "opaque" });
});

it("only compares declared physical sizes and requires new consent on every edit to dimensions or files", () => {
  expect(fileSize(file, "ft")).toBeNull();
  expect(fileSize(artwork, "in")).toEqual({ width: 24000, height: 36000 });
  const initial = reviseJob(job, sized);
  expect(initial.measurement).toEqual({ width: 2000, height: 3000 });
  expect(readyForCalendar(initial)).toBe(true);
  const bigger = reviseJob(initial, { ...initial, measurement: { width: 4000, height: 6000 } });
  expect(sizeChanges(bigger)[0].warning).toMatch(/blurry/);
  expect(readyForCalendar(bigger)).toBe(false);
  const kept = { ...bigger, sizeOverrideFileIds: ["art"], specialInstructions: "Hem" };
  expect(readyForCalendar(kept)).toBe(true);
  expect(oneBody(kept)).toMatchObject({ sizeOverrideFileIds: ["art"], specialInstructions: "Hem", measurement: bigger.measurement });
  const distorted = reviseJob(kept, { ...kept, measurement: { width: 6000, height: 8000 } });
  expect(sizeChanges(distorted)[0].warning).toMatch(/distorted/);
  expect(readyForCalendar(distorted)).toBe(false);
  expect(readyForCalendar(reviseJob(kept, { ...kept, files: [...kept.files] }))).toBe(false);
});

it("checks size quantities and never sends a calculated total", () => {
  const shirts = { ...job, sizeCounts: { S: 20, L: 30 } };
  expect(readyForCalendar(shirts)).toBe(true);
  expect(readyForCalendar({ ...shirts, quantity: 100 })).toBe(false);
  expect(oneBody(shirts)).not.toHaveProperty("totalMinor");
});

it("starts Monday across the year boundary and only opens priced dates with a promise", () => {
  const rush = { status: "rush" as const, day: "2027-01-01", priceMinor: 1001, readyBy: "2027-01-01T06:00:00Z" };
  const dates: Calendar = { today: rush.day, days: [rush], earliestDay: rush.day, earliestSecuredDay: null, expressAvailable: false };
  const days = fortnight(dates, rush.day);
  expect(days).toHaveLength(14);
  expect(days[0]).toMatchObject({ day: "2026-12-28", status: "past" });
  expect(days.filter(selectable)).toEqual([rush]);
  expect(selectable({ ...rush, status: "closed" })).toBe(false);
  expect(selectable({ ...rush, priceMinor: null })).toBe(false);
  expect(selectable({ ...rush, readyBy: null })).toBe(false);
});
