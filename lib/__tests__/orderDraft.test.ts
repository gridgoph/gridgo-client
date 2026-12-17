import * as api from "@/lib/api";
import * as one from "@/lib/oneOrder";
import { draftOf, restoreDraft, startingDraft } from "@/lib/orderDraft";
import { file, job, service } from "@/test/serviceOrder";

const order = { ...job, specs: { size: "a4" }, quantity: 100 };
const draft = draftOf(order, "map", { category: "marketing_collateral", timing: { mode: "dated", date: "2099-01-01" } });
const gone = new api.ApiError(404, { error: "not_found" });

let products: jest.SpyInstance, read: jest.SpyInstance;
beforeEach(() => {
  products = jest.spyOn(one, "oneServices").mockResolvedValue({ services: [service], requests: [] } as never);
  read = jest.spyOn(api, "getFile").mockImplementation(async (id) => ({ ...file, fileId: id }));
});
afterEach(() => jest.restoreAllMocks());

it("brings back the step, files and choices from what GRIDGO answers now", async () => {
  const answer = await restoreDraft(draft);
  expect(products).toHaveBeenCalledWith("marketing_collateral", undefined);
  expect(read).toHaveBeenCalledWith("art");
  expect(answer).toMatchObject({ step: "map", notice: "", timing: { mode: "dated", date: "2099-01-01" }, job: { specs: { size: "a4" }, quantity: 100 } });
  expect(answer!.job.service).toBe(service);
  expect(answer!.job.files).toHaveLength(1);
});

it("returns to Files with the rest when GRIDGO no longer has one file", async () => {
  read.mockImplementation(async (id) => { if (id === "old") throw gone; return { ...file, fileId: id }; });
  const answer = await restoreDraft({ ...draft, fileIds: ["old", "art"] });
  expect(answer).toMatchObject({ step: "files", notice: "One file is no longer available. Add it again." });
  expect(answer!.job.files.map((f) => f.file.fileId)).toEqual(["art"]);
});

it("says an upload did not finish and keeps the other files", async () => {
  const answer = await restoreDraft({ ...draft, step: "files", uploading: true });
  expect(answer).toMatchObject({ step: "files", notice: "Your last file didn’t finish uploading. Add it again." });
  expect(answer!.job.files).toHaveLength(1);
});

// They were lost in silence: the order came back at Printer, ready to send.
it.each([
  ["notes", { hadNotes: true }, "preview", { notes: true }],
  ["a link", { hadLinks: true }, "files", { links: true }],
  ["both", { hadLinks: true, hadNotes: true }, "files", { links: true, notes: true }],
])("comes back where %s can be typed again, never at Printer", async (_what, had, step, lost) => {
  expect(await restoreDraft({ ...draft, ...had })).toMatchObject({ step, lost });
});

it("still asks for them after a second reload", () => {
  expect(draftOf(order, "preview", { category: "marketing_collateral", hadNotes: true })).toMatchObject({ hadNotes: true });
});

it("asks for a new day when the chosen one has passed", async () => {
  const answer = await restoreDraft({ ...draft, timing: { mode: "dated", date: "2020-01-01" } });
  expect(answer).toMatchObject({ step: "preview", timing: { mode: "dated", date: "" } });
});

it("goes back to Preview when a choice or quantity is no longer sold", async () => {
  expect(await restoreDraft({ ...draft, specs: { size: "a0" } })).toMatchObject({ step: "preview", job: { quantity: 100 } });
  expect(await restoreDraft({ ...draft, quantity: 75 })).toMatchObject({ step: "preview", job: { quantity: 50 } });
});

it("answers nothing when the product is gone, and never mistakes a lost connection for a lost file", async () => {
  products.mockResolvedValueOnce({ services: [], requests: [] }).mockResolvedValueOnce({ services: [], requests: [] });
  expect(await restoreDraft(draft)).toBeNull();
  read.mockRejectedValue(new Error("offline"));
  await expect(restoreDraft(draft)).rejects.toThrow("offline");
});

it("starts a reorder on Files with its past files and the product's usual choices", async () => {
  const answer = await restoreDraft(startingDraft({ category: "marketing_collateral", product: service.serviceId, name: "Flyers" }, ["art"]));
  expect(answer).toMatchObject({ step: "files", notice: "", job: { quantity: 50 } });
  expect(answer!.job.files).toHaveLength(1);
});
