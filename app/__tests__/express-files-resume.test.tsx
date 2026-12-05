import { screen, waitFor } from "@testing-library/react-native";

import { FilesStep } from "@/components/express/FilesStep";
import * as api from "@/lib/api";
import { FILES_PICK_LOST } from "@/lib/pickerResume";
import { useExpress } from "@/store/express";
import { usePickerResume } from "@/store/pickerResume";
import { renderScreen } from "@/test/renderScreen";
import { PLAN_FILE } from "@/test/expressPreviewFixtures";

jest.mock("expo-router", () => ({ useRouter: () => ({ push: jest.fn(), back: jest.fn() }) }));
jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  prepareExpressPreview: jest.fn(async () => []),
  getFile: jest.fn(),
}));

// gridgo-client#548: Android closed GRIDGO behind the document picker on Files.
// The restarted app is back here with the files it had; the lost pick is said.

beforeEach(() => {
  jest.mocked(api.getFile).mockReset();
  useExpress.getState().reset();
  usePickerResume.setState({ picking: false, restored: null, lost: null });
});

it("brings back the files already stored and asks for the lost one again", async () => {
  jest.mocked(api.getFile).mockResolvedValue(PLAN_FILE);
  usePickerResume.setState({
    restored: { kind: "express_files", fileIds: [PLAN_FILE.fileId], planPreset: "whiteprint", userId: "u1", at: Date.now() },
  });

  await renderScreen(<FilesStep />);

  expect(await screen.findByText(FILES_PICK_LOST)).toBeTruthy();
  await waitFor(() => expect(useExpress.getState().files.map((file) => file.fileId)).toEqual([PLAN_FILE.fileId]));
  expect(api.getFile).toHaveBeenCalledWith(PLAN_FILE.fileId);
  expect(useExpress.getState().planPreset).toBe("whiteprint");
  expect(usePickerResume.getState().restored).toBeNull();
});

it("says nothing on an ordinary visit", async () => {
  await renderScreen(<FilesStep />);
  expect(screen.queryByText(FILES_PICK_LOST)).toBeNull();
  expect(api.getFile).not.toHaveBeenCalled();
});
