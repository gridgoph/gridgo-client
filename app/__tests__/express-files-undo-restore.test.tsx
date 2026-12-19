import { fireEvent, screen } from "@testing-library/react-native";

import { FilesStep } from "@/components/express/FilesStep";
import type { StoredFile } from "@/lib/api";
import { useExpress } from "@/store/express";
import { renderScreen } from "@/test/renderScreen";

jest.mock("expo-router", () => ({ useRouter: () => ({ push: jest.fn(), back: jest.fn() }) }));

const MENU = {
  fileId: "file_menu",
  state: "ready",
  originalFilename: "menu.pdf",
  detectedContentType: "application/pdf",
  size: 2000,
  detected: { pageCount: 4, pageSize: "A4", widthMilli: 210_000, heightMilli: 297_000 },
} as StoredFile;

// One press: this file holds one interacting test (see ENGINEERING.md, "one press per test").
it("puts the file back on the list with its settings when Undo is tapped", async () => {
  useExpress.getState().reset();
  useExpress.setState({ printVersion: 2 });
  useExpress.getState().addFile(MENU);
  useExpress.setState({ prints: useExpress.getState().prints.map((print) => ({ ...print, copies: 7 })) });
  useExpress.getState().removeFile(MENU.fileId);

  await renderScreen(<FilesStep />);
  expect(screen.getByText("Add your documents")).toBeTruthy();
  fireEvent.press(screen.getByRole("button", { name: "Undo removing menu.pdf" }));

  expect(await screen.findByText("menu.pdf")).toBeTruthy();
  expect(screen.queryByText("Removed menu.pdf")).toBeNull();
  expect(useExpress.getState().prints[0]).toMatchObject({ fileId: "file_menu", copies: 7 });
});
