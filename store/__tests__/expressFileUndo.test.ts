import * as api from "@/lib/api";
import { EXPRESS_TYPE_REFUSAL, defaultPrintV2 } from "@/lib/express";
import { REMOVED_FILE_UNDO_MS, REMOVED_FILE_UNDO_SCREEN_READER_MS, removedFileUndoMs, useExpress } from "@/store/express";

jest.mock("@/lib/api", () => ({ ...jest.requireActual("@/lib/api"), uploadFile: jest.fn() }));

const uploadFile = jest.mocked(api.uploadFile);

function stored(fileId: string, name: string): api.StoredFile {
  return {
    fileId,
    state: "ready",
    originalFilename: name,
    detectedContentType: "application/pdf",
    size: 2000,
    detected: { pageCount: 4, pageSize: "A4", widthMilli: 210_000, heightMilli: 297_000 },
  } as api.StoredFile;
}

const MENU = stored("file_menu", "menu.pdf");
const THESIS = stored("file_thesis", "thesis.pdf");
const POSTER = stored("file_poster", "poster.pdf");

async function settle() {
  for (let i = 0; i < 10; i += 1) await Promise.resolve();
}

beforeEach(() => {
  useExpress.getState().reset();
  uploadFile.mockReset();
  useExpress.setState({ printVersion: 2 });
  for (const file of [MENU, THESIS, POSTER]) useExpress.getState().addFile(file);
});

describe("removing a file on the Files step", () => {
  it("offers Undo, and Undo puts the file back where it was with its print settings", () => {
    const store = useExpress.getState();
    // The client set this file up before the stray tap: 12 copies of pages 2-3.
    useExpress.setState({
      prints: useExpress.getState().prints.map((print) =>
        print.fileId === THESIS.fileId ? { ...print, copies: 12, pageRange: "2-3" } : print,
      ),
      activeFileId: THESIS.fileId,
    });

    store.removeFile(THESIS.fileId);
    expect(useExpress.getState().files.map((file) => file.fileId)).toEqual(["file_menu", "file_poster"]);
    expect(useExpress.getState().removed?.file.originalFilename).toBe("thesis.pdf");
    expect(useExpress.getState().activeFileId).toBe("file_menu");

    useExpress.getState().undoRemove();
    const after = useExpress.getState();
    expect(after.files.map((file) => file.fileId)).toEqual(["file_menu", "file_thesis", "file_poster"]);
    expect(after.prints.map((print) => print.fileId)).toEqual(["file_menu", "file_thesis", "file_poster"]);
    expect(after.prints[1]).toMatchObject({ copies: 12, pageRange: "2-3" });
    expect(after.activeFileId).toBe("file_thesis");
    expect(after.removed).toBeNull();
  });

  it("brings back the only file, so an emptied order is not lost", () => {
    useExpress.getState().reset();
    useExpress.setState({ printVersion: 2 });
    useExpress.getState().addFile(MENU);
    useExpress.getState().removeFile(MENU.fileId);
    expect(useExpress.getState().files).toHaveLength(0);
    useExpress.getState().undoRemove();
    expect(useExpress.getState().files.map((file) => file.fileId)).toEqual(["file_menu"]);
    expect(useExpress.getState().prints).toEqual([defaultPrintV2(MENU)]);
    expect(useExpress.getState().activeFileId).toBe("file_menu");
  });

  it("keeps only the newest removal, and the offer ends when its time is up", () => {
    jest.useFakeTimers();
    try {
      useExpress.getState().removeFile(MENU.fileId);
      useExpress.getState().removeFile(POSTER.fileId);
      expect(useExpress.getState().removed?.file.fileId).toBe("file_poster");
      // An older offer's timer never ends a newer one.
      useExpress.getState().forgetRemoved("file_menu");
      expect(useExpress.getState().removed?.file.fileId).toBe("file_poster");
      expect(REMOVED_FILE_UNDO_MS).toBeGreaterThanOrEqual(5000);
      expect(removedFileUndoMs(false)).toBe(REMOVED_FILE_UNDO_MS);
      expect(removedFileUndoMs(true)).toBe(REMOVED_FILE_UNDO_SCREEN_READER_MS);
      expect(REMOVED_FILE_UNDO_SCREEN_READER_MS).toBeGreaterThan(REMOVED_FILE_UNDO_MS);
      useExpress.getState().forgetRemoved("file_poster");
      expect(useExpress.getState().removed).toBeNull();
      // Nothing to undo any more: the order stays as the client left it.
      useExpress.getState().undoRemove();
      expect(useExpress.getState().files.map((file) => file.fileId)).toEqual(["file_thesis"]);
    } finally {
      jest.useRealTimers();
    }
  });

  it("never brings a file back into a new order", () => {
    useExpress.getState().removeFile(MENU.fileId);
    useExpress.getState().reset();
    expect(useExpress.getState().removed).toBeNull();
    useExpress.getState().undoRemove();
    expect(useExpress.getState().files).toHaveLength(0);
  });

  it("follows the order's product when it changed while the file was out", () => {
    useExpress.getState().removeFile(POSTER.fileId);
    useExpress.setState({ prints: useExpress.getState().prints.map((print) => ({ ...print, product: "plans" as const })) });
    useExpress.getState().undoRemove();
    expect(useExpress.getState().prints.map((print) => print.product)).toEqual(["plans", "plans", "plans"]);
  });
});

describe("a file Express cannot print", () => {
  beforeEach(() => {
    useExpress.getState().reset();
  });

  it("is turned away on its row before anything is sent, naming the types and the size", () => {
    useExpress.getState().upload({ uri: "file:///notes.txt", name: "notes.txt", mimeType: "text/plain", size: 2050 });
    expect(uploadFile).not.toHaveBeenCalled();
    const [row] = useExpress.getState().uploads;
    expect(row).toMatchObject({ name: "notes.txt", refused: true, progress: null, error: EXPRESS_TYPE_REFUSAL });
    expect(row.error).toMatch(/PDF, Word, PNG or JPG/);
    expect(row.error).toMatch(/64 MB/);
    // Sending the same file again cannot help: only another file does.
    useExpress.getState().retryUpload(row.key);
    expect(uploadFile).not.toHaveBeenCalled();
  });

  it.each(["content_type_not_allowed", "purpose_media_type_not_allowed", "file_type_mismatch"])(
    "offers another file, not Try again, when GRIDGO answers %s",
    async (code) => {
      uploadFile.mockImplementationOnce(() => ({
        done: Promise.reject(new api.ApiError(415, { error: code })),
        cancel: jest.fn(),
      }));
      // Named like a PDF, so it is sent; the bytes are something else.
      useExpress.getState().upload({ uri: "file:///renamed.pdf", name: "renamed.pdf", mimeType: "application/pdf", size: 900 });
      await settle();
      const [row] = useExpress.getState().uploads;
      expect(row).toMatchObject({ refused: true, error: EXPRESS_TYPE_REFUSAL });
      expect(row.error).not.toMatch(/content_type|415|WebP/);
      useExpress.getState().retryUpload(row.key);
      expect(uploadFile).toHaveBeenCalledTimes(1);
    },
  );

  // Dev API, 19 Dec 2026: a .txt answered 415 with this body, and the row read
  // "The upload did not finish. Pick the file and try again." beside Try again.
  it("words GRIDGO's own invalid_file_type answer, never the generic line", async () => {
    uploadFile.mockImplementationOnce(() => ({
      done: Promise.reject(
        new api.ApiError(415, {
          error: "invalid_file_type",
          message: "This file type is not supported. Choose a JPEG, PNG, WebP, PDF, DOCX, or Photoshop file and try again.",
          reason: "content_type_not_allowed",
          purpose: "artwork",
        }),
      ),
      cancel: jest.fn(),
    }));
    useExpress.getState().upload({ uri: "file:///renamed.pdf", name: "renamed.pdf", mimeType: "application/pdf", size: 900 });
    await settle();
    const [row] = useExpress.getState().uploads;
    expect(row).toMatchObject({ refused: true, error: EXPRESS_TYPE_REFUSAL });
    expect(row.error).not.toMatch(/did not finish|try again/i);
  });

  it("keeps the iPhone HEIC advice, and still offers another file", async () => {
    uploadFile.mockImplementationOnce(() => ({
      done: Promise.reject(new api.ApiError(415, { error: "heic_not_supported" })),
      cancel: jest.fn(),
    }));
    useExpress.getState().upload({ uri: "file:///IMG_1.jpg", name: "IMG_1.jpg", mimeType: "image/jpeg", size: 900 });
    await settle();
    const [row] = useExpress.getState().uploads;
    expect(row.refused).toBe(true);
    expect(row.error).toMatch(/HEIC/);
  });

  it("still sends a file a dropped connection stopped, and keeps Try again for it", async () => {
    uploadFile.mockImplementationOnce(() => ({
      done: Promise.reject(new api.ApiError(0, null)),
      cancel: jest.fn(),
    }));
    useExpress.getState().upload({ uri: "file:///menu.pdf", name: "menu.pdf", mimeType: "application/pdf", size: 900 });
    await settle();
    const [row] = useExpress.getState().uploads;
    expect(row.refused).toBeFalsy();
    expect(row.error).toBeTruthy();
  });
});
