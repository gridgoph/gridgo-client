import * as api from "@/lib/api";
import { useExpress } from "@/store/express";
import { usePickerResume } from "@/store/pickerResume";
import { useSession } from "@/store/session";
import { PLAN_FILE } from "@/test/expressPreviewFixtures";

jest.mock("@/lib/api", () => ({ ...jest.requireActual("@/lib/api"), getFile: jest.fn() }));

// gridgo-client#548: "Continue your Express files" restores a fresh draft for
// that account and that draft only, and says what did not come back.

const owner = () => usePickerResume.getState().owner === "u1";

beforeEach(() => {
  jest.mocked(api.getFile).mockReset();
  useSession.setState({ user: { id: "u1" } as never, signingOut: false });
  useExpress.getState().reset();
});

it("brings the files and the plan back and counts the ones that failed", async () => {
  jest.mocked(api.getFile).mockImplementation(async (id: string) => {
    if (id === "gone") throw new Error("not found");
    return PLAN_FILE;
  });
  expect(await useExpress.getState().restoreFiles([PLAN_FILE.fileId, "gone"], "whiteprint", owner)).toBe(1);
  expect(useExpress.getState().files.map((file) => file.fileId)).toEqual([PLAN_FILE.fileId]);
  expect(useExpress.getState().planPreset).toBe("whiteprint");
});

it("writes nothing once the client left Express while a file was being read", async () => {
  let answer!: (file: api.StoredFile) => void;
  jest.mocked(api.getFile).mockReturnValue(new Promise((resolve) => (answer = resolve)));
  const restoring = useExpress.getState().restoreFiles([PLAN_FILE.fileId], null, owner);
  useExpress.getState().reset();
  answer(PLAN_FILE);
  expect(await restoring).toBeNull();
  expect(useExpress.getState().files).toEqual([]);
});

it("writes nothing into the next account's draft after a sign-out", async () => {
  let answer!: (file: api.StoredFile) => void;
  jest.mocked(api.getFile).mockReturnValue(new Promise((resolve) => (answer = resolve)));
  const restoring = useExpress.getState().restoreFiles([PLAN_FILE.fileId], null, owner);
  useSession.setState({ signingOut: true });
  useSession.setState({ user: { id: "u2" } as never, signingOut: false });
  answer(PLAN_FILE);
  expect(await restoring).toBeNull();
  expect(useExpress.getState().files).toEqual([]);
});
