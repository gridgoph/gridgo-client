import {
  COMPRESS_MIN_BYTES,
  jpegName,
  photoPlan,
  resizeTarget,
  uploadStage,
  uploadStageLine,
  uploadTotalTimeoutMs,
} from "@/lib/upload/policy";

describe("upload stages", () => {
  it("goes Sending % to Checking once every byte is out, and never says 100%", () => {
    expect(uploadStage(0.42)).toBe("sending");
    expect(uploadStageLine("sending", 0.42)).toBe("Sending · 42%");
    // Rounding must not reach 100 while bytes are still going.
    expect(uploadStageLine("sending", 0.999)).toBe("Sending · 99%");
    expect(uploadStage(1)).toBe("checking");
    expect(uploadStageLine("checking", 1)).toBe("Checking file…");
    expect(uploadStageLine("checking", 1, { slow: true })).toBe("Still checking… big files can take up to 2 minutes");
    expect(uploadStageLine("sending", null)).toBe("Sending…");
    expect(uploadStage(0, true)).toBe("preparing");
    for (const progress of [0, 0.5, 0.99, 1, null]) {
      expect(uploadStageLine(uploadStage(progress), progress)).not.toMatch(/100/);
    }
  });
});

describe("uploadTotalTimeoutMs", () => {
  it("gives every upload at least 90 s and a big file on a slow line more", () => {
    expect(uploadTotalTimeoutMs(null)).toBe(90_000);
    expect(uploadTotalTimeoutMs(500_000)).toBe(90_000);
    // 20 MB at 32 KB/s with half again: about 15 minutes.
    expect(uploadTotalTimeoutMs(20 * 1024 * 1024)).toBe(960_000);
  });
});

describe("photoPlan", () => {
  const big = COMPRESS_MIN_BYTES + 1;

  it("never touches artwork: it is what gets printed", () => {
    expect(photoPlan("artwork", { mimeType: "image/jpeg", size: 8_000_000 })).toBeNull();
  });

  it("shrinks a big photo to a 2048 px long edge at JPEG 0.8", () => {
    expect(photoPlan("payment_proof", { mimeType: "image/png", size: big })).toEqual({ longEdge: 2048, quality: 0.8 });
    expect(photoPlan("support_chat_image", { mimeType: "image/jpeg", size: big })).toEqual({ longEdge: 2048, quality: 0.8 });
  });

  it("keeps more pixels for verification papers", () => {
    expect(photoPlan("client_verification_document", { mimeType: "image/jpeg", size: big })?.longEdge).toBe(2560);
  });

  it("sends a small photo, a PDF or an unknown size as picked", () => {
    expect(photoPlan("payment_proof", { mimeType: "image/jpeg", size: 400_000 })).toBeNull();
    expect(photoPlan("payment_proof", { mimeType: "image/jpeg", size: null })).toBeNull();
    expect(photoPlan("client_verification_document", { mimeType: "application/pdf", size: 9_000_000 })).toBeNull();
  });

  it("always re-encodes HEIC, which GRIDGO refuses", () => {
    expect(photoPlan("refund_evidence", { mimeType: "image/heic", size: 200_000 })).not.toBeNull();
    expect(photoPlan("refund_evidence", { mimeType: null, name: "IMG_1.HEIC", size: null })).not.toBeNull();
  });
});

describe("resizeTarget and jpegName", () => {
  it("scales the long edge only when the image is bigger", () => {
    expect(resizeTarget(4000, 3000, 2048)).toEqual({ width: 2048 });
    expect(resizeTarget(3000, 4000, 2048)).toEqual({ height: 2048 });
    expect(resizeTarget(1080, 2048, 2048)).toBeNull();
  });

  it("names the JPEG it sends", () => {
    expect(jpegName("IMG_0412.HEIC")).toBe("IMG_0412.jpg");
    expect(jpegName("receipt.png")).toBe("receipt.jpg");
    expect(jpegName("")).toBe("photo.jpg");
  });
});
