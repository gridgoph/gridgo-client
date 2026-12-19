import { act, screen } from "@testing-library/react-native";
import { AccessibilityInfo } from "react-native";

import { FilesStep } from "@/components/express/FilesStep";
import type { StoredFile } from "@/lib/api";
import { REMOVED_FILE_UNDO_MS, REMOVED_FILE_UNDO_SCREEN_READER_MS, useExpress } from "@/store/express";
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

afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

it("keeps Undo open longer when a screen reader is active, then clears it once that window ends", async () => {
  jest.useFakeTimers();
  jest.spyOn(AccessibilityInfo, "isScreenReaderEnabled").mockResolvedValue(true);
  jest.spyOn(AccessibilityInfo, "addEventListener").mockReturnValue({ remove: jest.fn() } as never);

  useExpress.getState().reset();
  useExpress.setState({ printVersion: 2 });
  useExpress.getState().addFile(MENU);
  useExpress.getState().removeFile(MENU.fileId);

  await renderScreen(<FilesStep />);
  expect(screen.getByText("Removed menu.pdf")).toBeTruthy();

  // Flush the screen-reader check promise so the longer timer replaces the 6 s one.
  await act(async () => {
    await Promise.resolve();
  });

  // Still on screen after the sighted 6 s window has passed.
  await act(async () => {
    jest.advanceTimersByTime(REMOVED_FILE_UNDO_MS + 1000);
  });
  expect(screen.getByText("Removed menu.pdf")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Undo removing menu.pdf" })).toBeTruthy();

  // Clears once the screen-reader window finishes.
  await act(async () => {
    jest.advanceTimersByTime(REMOVED_FILE_UNDO_SCREEN_READER_MS);
  });
  expect(screen.queryByText("Removed menu.pdf")).toBeNull();
});

it("clears Undo after the ordinary window when no screen reader is active", async () => {
  jest.useFakeTimers();
  jest.spyOn(AccessibilityInfo, "isScreenReaderEnabled").mockResolvedValue(false);
  jest.spyOn(AccessibilityInfo, "addEventListener").mockReturnValue({ remove: jest.fn() } as never);

  useExpress.getState().reset();
  useExpress.setState({ printVersion: 2 });
  useExpress.getState().addFile(MENU);
  useExpress.getState().removeFile(MENU.fileId);

  await renderScreen(<FilesStep />);
  expect(screen.getByText("Removed menu.pdf")).toBeTruthy();

  await act(async () => {
    jest.advanceTimersByTime(REMOVED_FILE_UNDO_MS + 100);
  });
  expect(screen.queryByText("Removed menu.pdf")).toBeNull();
});
