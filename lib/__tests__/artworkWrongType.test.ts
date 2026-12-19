import { ApiError } from "@/lib/api";
import { artworkErrorMessage, wrongTypeRefusal } from "@/lib/artworkUpload";

// The dev API's real answer to a .txt sent as artwork (19 Dec 2026). Its code
// is `invalid_file_type`; the cause the app already knew is in `reason`.
const REFUSED = new ApiError(415, {
  error: "invalid_file_type",
  message: "This file type is not supported. Choose a JPEG, PNG, WebP, PDF, DOCX, or Photoshop file and try again.",
  reason: "content_type_not_allowed",
  purpose: "artwork",
});

it("names the accepted formats for GRIDGO's invalid_file_type, not the generic line", () => {
  const message = artworkErrorMessage(REFUSED);
  expect(message).toBe("Artwork has to be JPEG, PNG, WebP, PDF or Word document. Export it in one of those formats and pick it again.");
  expect(message).not.toMatch(/invalid_file_type|415|did not finish/);
});

it("still says so when an invalid_file_type answer carries no reason", () => {
  expect(artworkErrorMessage(new ApiError(415, { error: "invalid_file_type" }))).toMatch(/^Artwork has to be/);
});

it("keeps the iPhone HEIC advice when that is the reason", () => {
  const heic = new ApiError(415, { error: "invalid_file_type", reason: "heic_not_supported" });
  expect(artworkErrorMessage(heic)).toMatch(/HEIC/);
  expect(wrongTypeRefusal(heic)).toEqual({ heic: true });
});

it("tells a wrong kind of file from a failure that Try again can fix", () => {
  expect(wrongTypeRefusal(REFUSED)).toEqual({ heic: false });
  expect(wrongTypeRefusal(new ApiError(415, { error: "file_type_mismatch" }))).toEqual({ heic: false });
  expect(wrongTypeRefusal(new ApiError(502, null))).toBeNull();
  expect(wrongTypeRefusal(new ApiError(413, { error: "file_too_large" }))).toBeNull();
  expect(wrongTypeRefusal(new Error("Network request failed"))).toBeNull();
});
