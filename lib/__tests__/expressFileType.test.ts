import { EXPRESS_TYPE_REFUSAL, expressFileProblem, expressTypeProblem } from "@/lib/express";
import type { StoredFile } from "@/lib/api";

describe("expressTypeProblem", () => {
  it.each<[string, string | null]>([
    ["menu.pdf", "application/pdf"],
    ["letter.docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"],
    ["photo.png", "image/png"],
    ["photo.JPG", "image/jpeg"],
    ["photo.jpeg", null],
    // A picker that names no type, or a generic one: GRIDGO reads the bytes.
    ["scan.pdf", "application/octet-stream"],
    ["scan", "application/pdf"],
    ["scan", null],
    // Stored as artwork today when a picker lets it through: left to GRIDGO.
    ["art.webp", "image/webp"],
  ])("sends %s (%s)", (name, mimeType) => {
    expect(expressTypeProblem(name, mimeType)).toBeNull();
  });

  it.each<[string, string | null]>([
    ["notes.txt", "text/plain"],
    ["archive.zip", "application/zip"],
    ["sheet.xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"],
    ["old.doc", "application/msword"],
    ["clip.mp4", "video/mp4"],
    ["slides.pptx", null],
    ["notes", "text/plain"],
  ])("turns away %s (%s) in plain words", (name, mimeType) => {
    expect(expressTypeProblem(name, mimeType)).toBe(EXPRESS_TYPE_REFUSAL);
  });

  it("gives an iPhone HEIC photo its own way out", () => {
    expect(expressTypeProblem("IMG_0042.HEIC", "image/heic")).toMatch(/HEIC.*JPEG/);
    expect(expressTypeProblem("IMG_0042", "image/heif")).toMatch(/HEIC/);
  });

  it("names what Express takes and how big, and no code", () => {
    expect(EXPRESS_TYPE_REFUSAL).toBe(
      "Express cannot print this kind of file. Choose a PDF, Word, PNG or JPG file, up to 64 MB (Word up to 16 MB).",
    );
  });
});

it("says what to do about a file GRIDGO could not read", () => {
  const file = { state: "ready", size: 10, detectedContentType: "application/pdf", artworkCheck: { status: "failed" } } as StoredFile;
  expect(expressFileProblem(file)).toBe("GRIDGO could not read this file. Save it again as a PDF, then add the new file.");
});
