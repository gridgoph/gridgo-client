import type { ExpressOrder, ProductionItem, StoredFile } from "@/lib/api";
import { describeArtwork, isArtworkImage, isOrderArtwork, orderArtwork, readOrderArtwork } from "@/lib/orderArtwork";

const file = (overrides: Partial<StoredFile> = {}): StoredFile => ({
  fileId: "art1", purpose: "artwork", originalFilename: "Print.pdf", detectedContentType: "application/pdf", declaredContentType: "application/pdf", size: 1024,
  ownerId: "client1", state: "ready", createdAt: "today", readyAt: "today", references: [{ type: "order", id: "order1", field: "line:line1:artwork" }], ...overrides,
});

describe("production artwork", () => {
  it("distinguishes prepared Express files by line and paper without changing the actual file or custom label", () => {
    const productionItems = [
      { id: "1", artworkFileId: "one" },
      { id: "2", artworkFileId: "source" },
      { id: "3", artworkAttachments: [{ kind: "file", fileId: "third", label: "Front" }] },
    ] as ProductionItem[];
    const expressOrder = {
      printSettings: [
        { fileId: "two", sourceFileId: "source", paper: "short" },
        { fileId: "third", paper: "a3" },
        { fileId: "one", paper: "a4" },
      ],
    } as ExpressOrder;
    expect(orderArtwork({ productionItems, expressOrder })).toEqual([
      { fileId: "one", kind: "artwork", label: "File 1 · A4" },
      { fileId: "source", kind: "artwork", label: "File 2 · Short" },
      { fileId: "third", kind: "artwork", label: "Front" },
    ]);
    expressOrder.printSettings?.push({ ...expressOrder.printSettings[0], fileId: "another" });
    expect(orderArtwork({ productionItems, expressOrder })[1].label).toBeUndefined();
  });

  it("deduplicates all line and legacy artwork while keeping mockups distinct", () => {
    expect(orderArtwork({ artworkFileIds: ["a", "b"], mockupFileIds: ["m"], productionItems: [{ id: "line1", itemName: "Banner", quantity: 1, pricingUnit: null, packageQty: null, measurement: null, structuredSpec: {}, options: [], artworkFileId: "a", mockupFileId: "m" }] })).toEqual([
      { fileId: "a", kind: "artwork", itemName: "Banner" }, { fileId: "m", kind: "mockup", itemName: "Banner" }, { fileId: "b", kind: "artwork" },
    ]);
  });
  it("does not mistake a display filename for an uploaded file", () => expect(orderArtwork({})).toEqual([]));
  // Report C6625C57: every file on an item, in the client's order, under the client's own label.
  it("lists every attached file in the client's order, with its label", () => {
    expect(orderArtwork({ artworkFileIds: ["front", "logo", "back"], productionItems: [{
      id: "line1", itemName: "T-shirts", quantity: 1, pricingUnit: null, packageQty: null, measurement: null, structuredSpec: {}, options: [],
      artworkFileId: "front", mockupFileId: null, artworkAttachments: [
        { kind: "file", fileId: "front", label: "Front" },
        { kind: "link", formatCode: "canva_link", url: "https://www.canva.com/design/A/view" },
        { kind: "file", fileId: "logo", label: "Logo PDF", downloadUrl: "https://signed" },
        { kind: "file", fileId: "back" },
      ],
    }] })).toEqual([
      { fileId: "front", kind: "artwork", itemName: "T-shirts", label: "Front" },
      { fileId: "logo", kind: "artwork", itemName: "T-shirts", label: "Logo PDF" },
      { fileId: "back", kind: "artwork", itemName: "T-shirts" },
    ]);
  });
  it.each(["image/jpeg", "image/png", "image/webp"])("previews supported pixels: %s", (mime) => expect(isArtworkImage(file({ detectedContentType: mime }))).toBe(true));
  it.each(["application/pdf", "image/vnd.adobe.photoshop", "application/octet-stream"])("does not render a document as an image: %s", (mime) => expect(isArtworkImage(file({ detectedContentType: mime }))).toBe(false));
  it("accepts current line references and legacy order artwork", () => {
    expect(isOrderArtwork(file(), "order1", "artwork")).toBe(true);
    expect(isOrderArtwork(file({ references: [{ type: "order", id: "order1", field: "artworkFileIds" }] }), "order1", "artwork")).toBe(true);
    expect(isOrderArtwork(file({ purpose: "mockup", references: [{ type: "order", id: "order1", field: "line:line1:mockup" }] }), "order1", "mockup")).toBe(true);
  });
  it("refuses unrelated evidence, another order and unfinished files", () => {
    expect(isOrderArtwork(file({ purpose: "verification_document" }), "order1", "artwork")).toBe(false);
    expect(isOrderArtwork(file(), "order2", "artwork")).toBe(false);
    expect(isOrderArtwork(file({ state: "pending_upload" }), "order1", "artwork")).toBe(false);
  });
  it("reads a client's reference, which carries no field, by order and purpose", () => {
    expect(isOrderArtwork(file({ references: [{ type: "order", id: "order1" }] }), "order1", "artwork")).toBe(true);
    expect(isOrderArtwork(file({ references: [{ type: "order", id: "order2" }] }), "order1", "artwork")).toBe(false);
  });
  it("keeps a deleted file on the order so its row can say it was deleted, without asking for bytes", async () => {
    expect(isOrderArtwork(file({ state: "deleted" }), "order1", "artwork")).toBe(true);
    expect(isOrderArtwork(file({ state: "delete_pending" }), "order1", "artwork")).toBe(true);
    const reader = { getFile: jest.fn(async () => file({ state: "deleted", detectedContentType: "image/png" })), getDownloadUrl: jest.fn() };
    await expect(readOrderArtwork({ fileId: "art1", kind: "artwork" }, "order1", reader)).resolves.toMatchObject({ previewUrl: null });
    expect(reader.getDownloadUrl).not.toHaveBeenCalled();
  });
  it("keeps PDF metadata usable without requesting an image URL", async () => {
    const reader = { getFile: jest.fn(async () => file()), getDownloadUrl: jest.fn(async () => ({ url: "signed" })) };
    await expect(readOrderArtwork({ fileId: "art1", kind: "artwork" }, "order1", reader)).resolves.toMatchObject({ previewUrl: null });
    expect(reader.getDownloadUrl).not.toHaveBeenCalled();
  });
  it("never opens another file from the same order under the wrong label", async () => {
    const reader = { getFile: jest.fn(async () => file({ fileId: "art2", detectedContentType: "image/png" })), getDownloadUrl: jest.fn() };
    await expect(readOrderArtwork({ fileId: "art1", kind: "artwork" }, "order1", reader)).rejects.toThrow("not_production_artwork");
    expect(reader.getDownloadUrl).not.toHaveBeenCalled();
  });

  it("gets a fresh image URL and fails closed before downloading unrelated evidence", async () => {
    const reader = { getFile: jest.fn(async () => file({ detectedContentType: "image/png" })), getDownloadUrl: jest.fn(async () => ({ url: "fresh-signed" })) };
    await expect(readOrderArtwork({ fileId: "art1", kind: "artwork" }, "order1", reader)).resolves.toMatchObject({ previewUrl: "fresh-signed" });
    reader.getDownloadUrl.mockClear();
    reader.getFile.mockResolvedValue(file({ purpose: "verification_document" }));
    await expect(readOrderArtwork({ fileId: "art1", kind: "artwork" }, "order1", reader)).rejects.toThrow();
    expect(reader.getDownloadUrl).not.toHaveBeenCalled();
  });
  it("names PDFs rather than calling every attachment a photo", () => expect(describeArtwork(file())).toBe("PDF · 1 KB"));
});
