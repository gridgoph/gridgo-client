import * as api from "@/lib/api";
import { useExpress } from "@/store/express";

jest.mock("@/lib/api", () => ({ ...jest.requireActual("@/lib/api"), getFile: jest.fn() }));

const file = { fileId: "sample", detectedContentType: "application/pdf", detected: { pageCount: 3 } } as api.StoredFile;
const settings: api.ExpressGroupFile = { fileId: "sample", paper: "a4", colour: "bw", sides: "one", layout: "fit_to_paper", copies: 2, acceptedWarnings: [] };

beforeEach(() => useExpress.getState().reset());

it("doesn't load a previous group's file into a different draft", async () => {
  jest.mocked(api.getFile).mockResolvedValue(file);
  const delayed = useExpress.getState().startGroupFiles("previous", [settings]);
  await useExpress.getState().startGroupFiles("current", []);
  expect(await delayed).toBeTruthy();
  expect(useExpress.getState()).toMatchObject({ group: { id: "current" }, files: [] });
});

it("keeps the current draft if a group file fails to open, and restores the saved settings on retry", async () => {
  await useExpress.getState().startGroupFiles("original", []);
  jest.mocked(api.getFile).mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce(file);
  expect(await useExpress.getState().startGroupFiles("next", [settings])).toBeTruthy();
  expect(useExpress.getState().group?.id).toBe("original");
  expect(await useExpress.getState().startGroupFiles("next", [settings])).toBeNull();
  expect(useExpress.getState()).toMatchObject({ group: { id: "next" }, files: [file], prints: [{ copies: 2, paper: "a4" }] });
});
