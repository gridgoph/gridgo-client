import { addChatPhotos } from "@/lib/chatImages";

const photo = (name: string, extra: Record<string, unknown> = {}) => ({
  uri: `file:///cache/${name}`,
  name,
  mimeType: "image/jpeg",
  size: 1024,
  ...extra,
});
const keep = (asset: { uri: string; name: string; mimeType: string; size?: number | null }) => asset;

describe("addChatPhotos", () => {
  it("adds picked photos after the ones already waiting", () => {
    const result = addChatPhotos([photo("a.jpg")], [photo("b.jpg")], keep);
    expect(result).toEqual({ ok: true, pending: [photo("a.jpg"), { uri: "file:///cache/b.jpg", name: "b.jpg", mimeType: "image/jpeg", size: 1024 }] });
  });

  it("keeps the picked size, which decides whether a big photo is made smaller before sending", () => {
    const result = addChatPhotos([], [photo("counter.jpg", { size: 10_390_447 })], keep);
    expect(result).toEqual({ ok: true, pending: [expect.objectContaining({ size: 10_390_447 })] });
  });

  it("stops at a caller's own limit", () => {
    const three = ["a", "b", "c"].map((n) => photo(`${n}.jpg`));
    const limit = { max: 3, error: "A report can include up to 3 screenshots." };
    expect(addChatPhotos(three, [photo("d.jpg")], keep, limit)).toEqual({ ok: false, error: limit.error });
    expect(addChatPhotos(three.slice(1), [photo("d.jpg")], keep, limit).ok).toBe(true);
  });

  it("stops at four photos a message", () => {
    const four = ["a", "b", "c", "d"].map((n) => photo(`${n}.jpg`));
    expect(addChatPhotos(four, [photo("e.jpg")], keep)).toEqual({ ok: false, error: "A message can include up to 4 photos." });
  });

  it("refuses a file that is not a photo or is too large", () => {
    expect(addChatPhotos([], [photo("plan.pdf", { mimeType: "application/pdf" })], keep)).toEqual({
      ok: false,
      error: "Choose a JPEG, PNG, or WebP photo.",
    });
    expect(addChatPhotos([], [photo("big.jpg", { size: 16 * 1024 * 1024 })], keep)).toEqual({
      ok: false,
      error: "Photos can be up to 15 MB.",
    });
  });
});
