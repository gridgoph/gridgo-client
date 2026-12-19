import { fileFormatRefusalLine, refusedFile } from "@/lib/expressFileRefusal";

const png = { fileId: "file_png", detectedContentType: "image/png" };
const pdf = { fileId: "file_pdf", detectedContentType: "application/pdf" };
const docx = { fileId: "file_doc", detectedContentType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" };

describe("fileFormatRefusalLine", () => {
  it("names the refused type and the other types Documents prints", () => {
    expect(fileFormatRefusalLine({ product: "documents", file: png })).toBe(
      "This shop doesn't take PNG files. Add a PDF or a Word file instead, or try another shop.",
    );
    expect(fileFormatRefusalLine({ product: "documents", file: docx })).toBe(
      "This shop doesn't take Word files. Add a PDF or a photo instead, or try another shop.",
    );
  });

  it("offers Plans its own types, never Word", () => {
    expect(fileFormatRefusalLine({ product: "plans", file: png })).toBe(
      "This shop doesn't take PNG files. Add a PDF instead, or try another shop.",
    );
    expect(fileFormatRefusalLine({ product: "plans", file: docx })).toBe(
      "This shop doesn't take Word files. Add a PDF or a photo instead, or try another shop.",
    );
  });

  it("lists every type the service prints when the file's type is unknown", () => {
    expect(fileFormatRefusalLine({ product: "documents", file: null })).toBe(
      "This shop doesn't take that type of file. Add a PDF, a Word file or a photo instead, or try another shop.",
    );
    expect(fileFormatRefusalLine({ product: null, file: { detectedContentType: "application/zip" } })).toBe(
      "This shop doesn't take that type of file. Add a PDF, a Word file or a photo instead, or try another shop.",
    );
  });

  it("speaks of the order where no one shop was asked", () => {
    expect(fileFormatRefusalLine({ product: "documents", file: png, shop: false })).toBe(
      "This order can't take PNG files. Add a PDF or a Word file instead.",
    );
  });
});

describe("refusedFile", () => {
  it("is the file GRIDGO named", () => {
    expect(refusedFile([pdf, png], "file_png")).toBe(png);
  });

  it("is the only file when GRIDGO named none, and unknown among several", () => {
    expect(refusedFile([png], undefined)).toBe(png);
    expect(refusedFile([pdf, png], undefined)).toBeNull();
  });
});
