import { adminReview, calendarProblem, previewTiming, sameProduct, suggestedDate, type Calendar } from "@/lib/oneOrder";
import { jobSummary } from "@/lib/serviceOrder";
import { job, service } from "@/test/serviceOrder";

const calendar: Calendar = {
  today: "2026-12-15", earliestDay: "2026-12-15", earliestSecuredDay: "2026-12-18", days: [], expressAvailable: false,
};

it("starts on the secured date when Express is unavailable and remembers a later explicit choice", () => {
  expect(previewTiming(undefined, calendar)).toEqual({ mode: "dated", date: "2026-12-18" });
  expect(previewTiming({ mode: "now" }, calendar)).toEqual({ mode: "now" });
  expect(previewTiming(undefined, { ...calendar, expressAvailable: true })).toEqual({ mode: "now" });
  expect(previewTiming({ mode: "dated", date: calendar.today }, calendar)).toEqual({ mode: "dated", date: calendar.today });
  expect(suggestedDate(calendar)).toBe("2026-12-18");
  expect(suggestedDate({ ...calendar, earliestSecuredDay: null })).toBe(calendar.today);
});

it("says what is missing for apparel and unmeasured artwork", () => {
  const shirts = { ...job, service: { ...service, serviceId: "ap_shirts" } };
  expect(calendarProblem(shirts)).toMatch(/how many/);
  expect(calendarProblem({ ...shirts, sizeCounts: { L: 0 }, quantity: 0 })).toMatch(/how many/);
  expect(calendarProblem({ ...job, service: { ...service, measureUnit: "ft" } })).toMatch(/print size/);
  expect(calendarProblem(job)).toBe("");
});

it("resumes the same product without overwriting the draft and omits unselected labels", () => {
  const draft = { ...job, specs: { ...job.specs, box: "a" } };
  expect(sameProduct(draft, service)).toBe(true);
  expect(sameProduct(draft, service, "a")).toBe(true);
  expect(sameProduct(draft, service, "b")).toBe(false);
  expect(sameProduct(draft, { ...service, serviceId: "other" })).toBe(false);
  const controls = [...service.controls, { key: "finish", label: "Finish", optional: true, options: [] }];
  expect(jobSummary({ ...draft, service: { ...service, controls } })).toBe("A5");
});

it("keeps the size breakdown and note in Admin's visible description and never truncates it", () => {
  const shirts = { ...job, quantity: 500, sizeCounts: { M: 300, L: 200 }, specialInstructions: "Fold separately" };
  const result = adminReview(shirts, "Shirts");
  expect(result.need).toBe("Shirts\nM × 300, L × 200\nFold separately");
  expect(result.problem).toBe("");
  expect(adminReview({ ...shirts, quantity: 501 }, "Shirts").problem).toMatch(/each size/);
  expect(adminReview(shirts, "A".repeat(290)).problem).toMatch(/300/);
});

it("stops unsupported big orders before sending partial specifications", () => {
  const control = { key: "option_finish", label: "Finish", options: [{ id: "f", label: "Frame" }] };
  const extra = { ...job, service: { ...service, controls: [...service.controls, control] } };
  expect(adminReview(extra, "Print").problem).toBe("");
  expect(adminReview({ ...extra, specs: { option_finish: "f" } }, "Print").problem).toMatch(/Finish/);
  const measured = adminReview({ ...job, service: { ...service, measureUnit: "ft" },
    measurement: { width: 2000, height: 3000 }, sizeOverrideFileIds: ["art"] }, "Print");
  expect(measured.problem).toMatch(/measurements/);
  expect(measured.details).toBe("2 × 3 ft\nKeep the chosen print size");
});
