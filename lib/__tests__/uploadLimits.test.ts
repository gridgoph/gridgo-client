import { artworkPickRefusal, fileTooLargeMessage } from "@/lib/artworkUpload";
import { expressFileProblem, expressLimitProblem } from "@/lib/express";
import {
  DOCX_LIMIT_BYTES,
  EXPRESS_LIMIT_BYTES,
  UPLOAD_LIMIT_BYTES,
  formatFileSize,
  isOverLimit,
  tooLargeLine,
  uploadLimitBytes,
} from "@/lib/upload/limits";
import type { StoredFile } from "@/lib/api";

const MIB = 1024 * 1024;
const ARTWORK = 99_000_000;

describe("each purpose's limit, as GRIDGO's PURPOSE_POLICIES has it", () => {
  it("mirrors the API for the purposes this app sends", () => {
    expect(UPLOAD_LIMIT_BYTES).toMatchObject({
      artwork: 99_000_000,
      mockup: 20 * MIB,
      payment_proof: 15 * MIB,
      cash_repayment_proof: 15 * MIB,
      cash_remedy_qr: 5 * MIB,
      refund_qr: 5 * MIB,
      refund_evidence: 15 * MIB,
      approval_signature: 2 * MIB,
      approval_sample_photo: 20 * MIB,
      client_verification_document: 20 * MIB,
      client_shop_chat_attachment: 10 * MIB,
      support_chat_image: 15 * MIB,
      delivery_chat_image: 15 * MIB,
    });
  });

  it("gives a Word file its own 16 MB, and lets a ceiling narrow it further", () => {
    expect(uploadLimitBytes("artwork", { name: "thesis.pdf" })).toBe(ARTWORK);
    expect(uploadLimitBytes("artwork", { name: "thesis.docx" })).toBe(DOCX_LIMIT_BYTES);
    expect(
      uploadLimitBytes("artwork", {
        name: "thesis",
        mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      }),
    ).toBe(DOCX_LIMIT_BYTES);
    expect(uploadLimitBytes("artwork", { name: "menu.pdf" }, EXPRESS_LIMIT_BYTES)).toBe(64 * MIB);
    expect(uploadLimitBytes("artwork", { name: "menu.docx" }, EXPRESS_LIMIT_BYTES)).toBe(DOCX_LIMIT_BYTES);
  });

  it("leaves a purpose it does not know to GRIDGO", () => {
    expect(uploadLimitBytes("some_new_purpose", { name: "a.png" })).toBeNull();
  });
});

describe("the size sentence", () => {
  it("allows a file of exactly the limit and refuses one byte more", () => {
    expect(isOverLimit(ARTWORK, ARTWORK)).toBe(false);
    expect(isOverLimit(ARTWORK + 1, ARTWORK)).toBe(true);
    expect(isOverLimit(null, ARTWORK)).toBe(false);
    expect(isOverLimit(ARTWORK + 1, null)).toBe(false);
  });

  it("says both numbers", () => {
    expect(tooLargeLine(42 * MIB, 20 * MIB)).toBe("This file is 42 MB. The limit for this upload is 20 MB.");
  });

  it("calls a file one byte over 'just over', never '100 MB, limit 100 MB'", () => {
    expect(tooLargeLine(ARTWORK + 1, ARTWORK)).toBe("This file is just over 100 MB. The limit for this upload is 100 MB.");
  });

  it("says only the limit when nobody could tell the size", () => {
    expect(tooLargeLine(null, 20 * MIB)).toBe("This file is over the 20 MB limit for this upload.");
  });

  it("rounds like a person would read it", () => {
    expect(formatFileSize(820 * 1024)).toBe("820 KB");
    expect(formatFileSize(4.24 * MIB)).toBe("4.2 MB");
    expect(formatFileSize(5 * MIB)).toBe("5 MB");
    expect(formatFileSize(42.4 * MIB)).toBe("42 MB");
  });

  it("takes GRIDGO's maxBytes from a 413, and its older maxMiB", () => {
    expect(fileTooLargeMessage({ maxBytes: ARTWORK, size: 150_000_000 })).toMatch(
      /^This file is 150 MB\. The limit for this upload is 100 MB\./,
    );
    expect(fileTooLargeMessage({ maxBytes: 20 * MIB, size: 42 * MIB })).toMatch(
      /^This file is 42 MB\. The limit for this upload is 20 MB\./,
    );
    expect(fileTooLargeMessage({ maxMiB: 15, purpose: "refund_evidence" })).toBe(
      "This file is over the 15 MB limit for this upload. Choose a smaller photo, or take a screenshot of it, then try again.",
    );
  });
});

describe("artworkPickRefusal", () => {
  it("refuses before sending, as a size refusal only another file can answer", () => {
    expect(artworkPickRefusal({ name: "poster.pdf", size: ARTWORK + 1 })).toEqual({
      error: "This file is just over 100 MB. The limit for this upload is 100 MB. Flatten the layers or export at a lower resolution, then choose it again.",
      refusal: "size",
    });
    expect(artworkPickRefusal({ name: "poster.pdf", size: ARTWORK })).toBeNull();
  });

  it("refuses an empty file", () => {
    expect(artworkPickRefusal({ name: "blank.pdf", size: 0 })).toMatchObject({ refusal: "size", error: expect.stringMatching(/empty/) });
  });

  it("lets a file with no known size through: GRIDGO still checks it", () => {
    expect(artworkPickRefusal({ name: "poster.pdf", size: null })).toBeNull();
  });

  it("holds Express to 64 MB", () => {
    expect(artworkPickRefusal({ name: "menu.pdf", size: 70 * MIB }, undefined, EXPRESS_LIMIT_BYTES)?.error).toBe(
      "This file is 70 MB. The limit for this upload is 64 MB. Save a smaller copy, or split it into parts, then choose it again.",
    );
  });
});

describe("Express bounds on a file already stored (My files)", () => {
  const file = (overrides: Partial<StoredFile>) =>
    ({
      fileId: "file_1",
      state: "ready",
      originalFilename: "thesis.pdf",
      detectedContentType: "application/pdf",
      size: 2 * MIB,
      detected: { kind: "pdf", pageCount: 12 },
      artworkCheck: { status: "passed" },
      ...overrides,
    }) as StoredFile;

  it("passes a file inside both bounds, exactly at them included", () => {
    expect(expressLimitProblem(file({}))).toBeNull();
    expect(expressLimitProblem(file({ size: 64 * MIB, detected: { kind: "pdf", pageCount: 200 } as StoredFile["detected"] }))).toBeNull();
  });

  it("refuses one over 64 MB with both sizes", () => {
    expect(expressLimitProblem(file({ size: 120 * MIB }))).toBe(
      "This file is 120 MB. The limit for Express is 64 MB. Save a smaller copy, or split it into parts.",
    );
    expect(expressFileProblem(file({ size: 120 * MIB }))).toMatch(/limit for Express is 64 MB/);
  });

  it("refuses one over 200 pages", () => {
    expect(expressLimitProblem(file({ detected: { kind: "pdf", pageCount: 201 } as StoredFile["detected"] }))).toBe(
      "This file has 201 pages. Express takes up to 200 pages per file. Split it into smaller files.",
    );
  });
});
