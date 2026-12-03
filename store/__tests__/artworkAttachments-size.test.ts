import * as api from "@/lib/api";
import type { ArtworkAttachment, Cart, CartLineRecord, CatalogItem, StoredFile } from "@/lib/api";
import { useArtworkAttachments } from "@/store/artworkAttachments";
import { useCart } from "@/store/cart";

// A basket item's artwork and the size of what is picked: refused on the row
// with both numbers before any byte moves, and answered by another file
// chosen right there (gridgo-api#520 app handoff).

jest.mock("@/lib/api", () => {
  const actual = jest.requireActual("@/lib/api");
  return { ...actual, updateCartLine: jest.fn(), uploadFile: jest.fn(), getFile: jest.fn() };
});

const MIB = 1024 * 1024;
type Picked = { uri: string; name: string; mimeType: string; size?: number };
let mockPicks: ({ canceled: true } | { canceled: false; assets: Picked[] })[] = [];
const mockGetInfo = jest.fn();
jest.mock("@/lib/nativeModules", () => ({
  FILE_PICKER_NEEDS_REBUILD: "rebuild",
  getDocumentPickerNative: () => ({ getDocumentAsync: async () => mockPicks.shift() ?? { canceled: true } }),
  getFileSystemLegacyNative: () => ({ getInfoAsync: (...args: unknown[]) => mockGetInfo(...args) }),
}));

const updateCartLine = jest.mocked(api.updateCartLine);
const uploadFile = jest.mocked(api.uploadFile);

function line(entries: ArtworkAttachment[]): CartLineRecord {
  return {
    id: "cline_1",
    supplierId: "user_shop",
    catalogItemId: "sci_tarp",
    quantity: 1,
    optionIds: [],
    measurement: null,
    structuredSpec: {},
    artworkFileId: null,
    artworkLinks: [],
    artworkAttachments: entries,
    mockupFileId: null,
    dropoff: null,
    sortOrder: 0,
    listing: { id: "sci_tarp", name: "Tarpaulin", acceptedFormats: [] } as unknown as CatalogItem,
    lineSubtotalMinor: 2500,
  };
}

function cart(entries: ArtworkAttachment[]): Cart {
  return {
    id: "cart_1",
    state: "draft",
    version: 1,
    serviceLevel: "standard",
    scheduledFor: null,
    fulfillmentMode: "delivery",
    defaultDropoff: null,
    lines: [line(entries)],
    checkedOutOrderId: null,
    createdAt: "2026-12-03T00:00:00.000Z",
    updatedAt: "2026-12-03T00:00:00.000Z",
  };
}

const stored = (fileId: string) =>
  ({ fileId, purpose: "artwork", originalFilename: `${fileId}.pdf`, detectedContentType: "application/pdf", size: 30 * MIB, state: "ready", artworkCheck: { status: "passed" } }) as StoredFile;

const uploads = () => useArtworkAttachments.getState().uploads.cline_1 ?? [];

beforeEach(() => {
  mockPicks = [];
  mockGetInfo.mockReset();
  updateCartLine.mockReset();
  uploadFile.mockReset();
  useArtworkAttachments.getState().reset();
  useCart.setState({ cartId: "cart_1", cart: cart([]), loading: false, busy: false, error: null });
  updateCartLine.mockImplementation(async (_cartId, _lineId, input) => cart(input.artworkAttachments ?? []));
});

it("weighs a file the picker gave no size for, and refuses it on its row without sending", async () => {
  mockPicks = [{ canceled: false, assets: [{ uri: "file:///cache/banner.pdf", name: "banner.pdf", mimeType: "application/pdf" }] }];
  mockGetInfo.mockResolvedValueOnce({ exists: true, isDirectory: false, size: 150_000_000 });

  await useArtworkAttachments.getState().pick("cline_1");

  expect(uploadFile).not.toHaveBeenCalled();
  expect(uploads()).toEqual([
    expect.objectContaining({
      phase: "failed",
      fileName: "banner.pdf",
      refusal: "size",
      error: expect.stringMatching(/^This file is 150 MB\. The limit for this upload is 100 MB\./),
    }),
  ]);
});

it("marks GRIDGO's own 413 as a size refusal: Try again would meet it again", async () => {
  mockPicks = [{ canceled: false, assets: [{ uri: "file:///a.pdf", name: "a.pdf", mimeType: "application/pdf", size: 42 * MIB }] }];
  uploadFile.mockImplementation(() => ({
    done: Promise.reject(new api.ApiError(413, { error: "file_too_large", maxBytes: 20 * MIB, purpose: "artwork" })),
    cancel: jest.fn(),
  }));

  await useArtworkAttachments.getState().pick("cline_1");

  expect(uploads()[0]).toMatchObject({
    phase: "failed",
    refusal: "size",
    error: expect.stringMatching(/^This file is 42 MB\. The limit for this upload is 20 MB\./),
  });
});

it("keeps a connection failure retryable, with the same file and key", async () => {
  mockPicks = [{ canceled: false, assets: [{ uri: "file:///a.pdf", name: "a.pdf", mimeType: "application/pdf", size: 35 * MIB }] }];
  uploadFile.mockImplementationOnce(() => ({ done: Promise.reject(new TypeError("Network request failed")), cancel: jest.fn() }));

  await useArtworkAttachments.getState().pick("cline_1");
  const [failed] = uploads();
  expect(failed).toMatchObject({ phase: "failed", refusal: null });

  uploadFile.mockImplementationOnce(() => ({ done: Promise.resolve(stored("file_a")), cancel: jest.fn() }));
  await useArtworkAttachments.getState().retry("cline_1", failed.key);

  expect(uploadFile.mock.calls[1][0]).toEqual(uploadFile.mock.calls[0][0]);
  expect(uploadFile.mock.calls[1][3]?.idempotencyKey).toBe(uploadFile.mock.calls[0][3]?.idempotencyKey);
  expect(useCart.getState().cart?.lines[0].artworkAttachments).toEqual([{ kind: "file", fileId: "file_a" }]);
});

it("Choose another file keeps the refusal when the picker is closed, and replaces it when a file is picked", async () => {
  mockPicks = [{ canceled: false, assets: [{ uri: "file:///big.pdf", name: "big.pdf", mimeType: "application/pdf", size: 201 * MIB }] }];
  await useArtworkAttachments.getState().pick("cline_1");
  const [refused] = uploads();

  mockPicks = [{ canceled: true }];
  await useArtworkAttachments.getState().swap("cline_1", refused.key);
  expect(uploads()).toEqual([refused]);

  mockPicks = [{ canceled: false, assets: [{ uri: "file:///small.pdf", name: "small.pdf", mimeType: "application/pdf", size: 60 * MIB }] }];
  uploadFile.mockImplementation(() => ({ done: Promise.resolve(stored("file_small")), cancel: jest.fn() }));
  await useArtworkAttachments.getState().swap("cline_1", refused.key);

  expect(uploads()).toEqual([]);
  expect(useCart.getState().cart?.lines[0].artworkAttachments).toEqual([{ kind: "file", fileId: "file_small" }]);
});
