import { fireEvent, screen, waitFor } from "@testing-library/react-native";

import MyFilesScreen from "@/app/my-files";
import { ARTWORK_RETENTION_NOTE } from "@/lib/artworkDeletion";
import { useExpress } from "@/store/express";
import { useMyFiles } from "@/store/myFiles";

import { FRONT, holdShirtLine } from "../../test/artworkAttachmentFixtures";
import { documentCart } from "../../test/artworkPagesFixtures";
import { renderScreen } from "../../test/renderScreen";
import { savedFile, savedFilesPage } from "../../test/myFilesFixtures";

const mockBack = jest.fn();
let mockParams: { lineId?: string; for?: string };

jest.mock("expo-router", () => ({
  useFocusEffect: (effect: () => void | (() => void)) => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { useEffect } = require("react");
    useEffect(effect, [effect]);
  },
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), back: mockBack }),
  useLocalSearchParams: () => mockParams,
}));

jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  listSavedFiles: jest.fn(),
  updateCartLine: jest.fn(),
  getFile: jest.fn(async () => ({})),
}));

// eslint-disable-next-line @typescript-eslint/no-require-imports
const api = require("@/lib/api");

beforeEach(() => {
  jest.clearAllMocks();
  mockParams = { lineId: "cline_1" };
  useMyFiles.getState().reset();
  holdShirtLine([FRONT]);
  api.listSavedFiles.mockResolvedValue(
    savedFilesPage([
      savedFile(),
      savedFile({ fileId: "file_layers", originalFilename: "layers.psd", detectedContentType: "image/vnd.adobe.photoshop", previewUrl: null }),
    ]),
  );
  api.updateCartLine.mockImplementation(async () => documentCart());
});

it("chooses for the item: says why a file it cannot take is not offered", async () => {
  await renderScreen(<MyFilesScreen />);

  expect(await screen.findByLabelText("Add to this item: opening-banner.png")).toBeTruthy();
  expect(screen.getByLabelText("Add to this item: layers.psd").props.accessibilityState).toMatchObject({ disabled: true });
  expect(screen.getByText("T-shirts does not take this kind of file.")).toBeTruthy();
  expect(screen.queryByLabelText("Delete opening-banner.png")).toBeNull();
});

it("identifies a file already on this item and leaves Open available", async () => {
  api.listSavedFiles.mockResolvedValue(savedFilesPage([savedFile({ fileId: "file_front" })]));
  await renderScreen(<MyFilesScreen />);
  expect(await screen.findByLabelText("Attached: opening-banner.png")).toBeOnTheScreen();
  expect(screen.queryByText("Add to this item")).toBeNull();
  expect(screen.getByLabelText("Open opening-banner.png")).toBeEnabled();
});

it("puts the saved file on the item and goes back to the Artwork step", async () => {
  await renderScreen(<MyFilesScreen />);

  fireEvent.press(await screen.findByLabelText("Add to this item: opening-banner.png"));

  await waitFor(() =>
    expect(api.updateCartLine).toHaveBeenCalledWith("cart_1", "cline_1", {
      artworkAttachments: [FRONT, { kind: "file", fileId: "file_banner" }],
    }),
  );
  await waitFor(() => expect(mockBack).toHaveBeenCalled());
});

it("marks only the selected file busy, blocks a second add and recovers on failure", async () => {
  api.listSavedFiles.mockResolvedValue(savedFilesPage([
    savedFile(),
    savedFile({ fileId: "file_second", originalFilename: "second.png" }),
  ]));
  let fail!: () => void;
  api.updateCartLine.mockReturnValueOnce(new Promise((_, reject) => {
    fail = () => reject(new Error("offline"));
  }));
  await renderScreen(<MyFilesScreen />);
  await fireEvent.press(await screen.findByLabelText("Add to this item: second.png"));
  expect(screen.getByLabelText("Adding…: second.png").props.accessibilityState.busy).toBe(true);
  const other = screen.getByLabelText("Add to this item: opening-banner.png");
  expect(other).toBeDisabled();
  await fireEvent.press(other);
  expect(api.updateCartLine).toHaveBeenCalledTimes(1);
  fail();
  await waitFor(() => expect(screen.getByLabelText("Add to this item: second.png")).toBeEnabled());
  expect(screen.getByLabelText("Add to this item: opening-banner.png")).toBeEnabled();
});

it("keeps Express busy on just the chosen row and shows a refusal without leaving", async () => {
  mockParams = { for: "express" };
  let refuse!: (reason: string) => void;
  const add = jest.spyOn(useExpress.getState(), "addSavedFile").mockReturnValueOnce(
    new Promise((resolve) => { refuse = resolve; }),
  );
  try {
    await renderScreen(<MyFilesScreen />);
    await fireEvent.press(await screen.findByLabelText("Add to Express: opening-banner.png"));
    expect(screen.getByLabelText("Adding…: opening-banner.png").props.accessibilityState.busy).toBe(true);
    expect(screen.getByLabelText("Add to Express: layers.psd")).toBeDisabled();
    expect(add).toHaveBeenCalledWith("file_banner");
    refuse("File is too large for Express.");
    expect(await screen.findByText("File is too large for Express.")).toBeOnTheScreen();
    expect(screen.getByLabelText("Add to Express: opening-banner.png")).toBeEnabled();
    expect(mockBack).not.toHaveBeenCalled();
  } finally {
    add.mockRestore();
  }
});

it.each([
  [{ lineId: "cline_1" }, "Back to your artwork"],
  [{ for: "express" }, "Back to Express"],
])("explains an empty picker, keeps the full retention notice and returns to the caller %s", async (params, label) => {
  mockParams = params;
  api.listSavedFiles.mockResolvedValue(savedFilesPage([]));
  await renderScreen(<MyFilesScreen />);
  expect(await screen.findByText("Nothing saved yet")).toBeTruthy();
  expect(screen.queryByText(/Choose a saved file/)).toBeNull();
  const more = screen.getByRole("button", { name: /^How long GRIDGO keeps files/ });
  expect(more.props.accessibilityState).toMatchObject({ expanded: false });
  expect(screen.queryByText(ARTWORK_RETENTION_NOTE)).toBeNull();
  await fireEvent.press(more);
  expect(screen.getByText(ARTWORK_RETENTION_NOTE)).toBeTruthy();
  await fireEvent.press(screen.getByText(label));
  expect(mockBack).toHaveBeenCalledTimes(1);
});
