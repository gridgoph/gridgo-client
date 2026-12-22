import * as api from "@/lib/api";
import { useExpress } from "@/store/express";

jest.mock("@/lib/api", () => ({ ...jest.requireActual("@/lib/api"), getFile: jest.fn() }));

const file = (fileId: string) =>
  ({ fileId, state: "ready", size: 1000, originalFilename: `${fileId}.pdf`, detectedContentType: "application/pdf", detected: { pageCount: 3 } }) as unknown as api.StoredFile;
const setting = (fileId: string) =>
  ({
    fileId, copies: 2, paper: "long", colour: "bw", sides: "two", layout: "fit_to_paper", note: "Staple it", acceptedWarnings: ["rgb_colour"],
    pages: { range: "1-2", total: 3, printed: 2 }, printVersion: 2, productType: "documents", colourMode: "all_bw", orientation: "portrait",
  }) as unknown as api.ExpressPrintSetting;

beforeEach(() => {
  useExpress.getState().reset();
  jest.mocked(api.getFile).mockImplementation(async (id) => file(id));
});

// Redmi check, 23 Dec 2026: "As soon as possible" on a Reorder opened an empty Express.
it("brings a past document's file, copies and settings to the Files step, to be checked again", async () => {
  await useExpress.getState().startReorder([{ fileId: "f1", setting: setting("f1") }]);
  expect(useExpress.getState()).toMatchObject({
    step: "files",
    files: [{ fileId: "f1" }],
    activeFileId: "f1",
    tickedKey: null,
    prints: [{ fileId: "f1", copies: 2, paper: "long", sides: "two", pageRange: "1-2", note: "Staple it", colourMode: "all_bw", orientation: "portrait", acceptedWarnings: [] }],
  });
});

it("leaves off a file GRIDGO no longer keeps, and starts a regular order's file with today's settings", async () => {
  jest.mocked(api.getFile).mockImplementation(async (id) => {
    if (id === "gone") throw new Error("404");
    return file(id);
  });
  await useExpress.getState().startReorder([{ fileId: "gone", setting: setting("gone") }, { fileId: "f2", setting: null }]);
  expect(useExpress.getState().files.map((row) => row.fileId)).toEqual(["f2"]);
  expect(useExpress.getState().prints).toMatchObject([{ fileId: "f2", copies: 1 }]);
});

it("keeps a file picked while the past ones were read, and never fills a later order", async () => {
  let answer: (value: api.StoredFile) => void = () => undefined;
  jest.mocked(api.getFile).mockReturnValue(new Promise((resolve) => { answer = resolve; }));
  const first = useExpress.getState().startReorder([{ fileId: "f1", setting: setting("f1") }]);
  useExpress.getState().addFile(file("mine"));
  answer(file("f1"));
  await first;
  expect(useExpress.getState().files.map((row) => row.fileId)).toEqual(["f1", "mine"]);

  const late = useExpress.getState().startReorder([{ fileId: "f1", setting: setting("f1") }]);
  useExpress.getState().reset();
  answer(file("f1"));
  await late;
  expect(useExpress.getState().files).toEqual([]);
});
