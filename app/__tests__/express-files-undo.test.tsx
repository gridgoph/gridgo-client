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
it("says the file was removed and offers Undo instead of losing it silently", async () => {
  useExpress.getState().reset();
  useExpress.setState({ printVersion: 2 });
  useExpress.getState().addFile(MENU);

  await renderScreen(<FilesStep />);
  expect(screen.queryByText("Removed menu.pdf")).toBeNull();
  fireEvent.press(screen.getByRole("button", { name: "Remove menu.pdf" }));

  expect(await screen.findByText("Removed menu.pdf")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Undo removing menu.pdf" })).toBeTruthy();
  expect(useExpress.getState().files).toHaveLength(0);
});
