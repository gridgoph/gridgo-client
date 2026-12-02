import { measureFileSize } from "@/lib/upload/fileSize";

const mockGetInfo = jest.fn();
jest.mock("expo-file-system/legacy", () => ({ getInfoAsync: (...args: unknown[]) => mockGetInfo(...args) }));

beforeEach(() => mockGetInfo.mockReset());

it("trusts the picker's size, zero included, and never stats", async () => {
  await expect(measureFileSize({ uri: "file:///a.pdf", size: 1234 })).resolves.toBe(1234);
  await expect(measureFileSize({ uri: "file:///empty.pdf", size: 0 })).resolves.toBe(0);
  expect(mockGetInfo).not.toHaveBeenCalled();
});

it("reads a browser File's own size", async () => {
  const file = new Blob(["x".repeat(10)]);
  await expect(measureFileSize({ uri: "blob:1", file })).resolves.toBe(10);
});

it("stats the file when the picker leaves the size out", async () => {
  mockGetInfo.mockResolvedValueOnce({ exists: true, size: 42_000_000, isDirectory: false });
  await expect(measureFileSize({ uri: "file:///cache/poster.pdf", size: null })).resolves.toBe(42_000_000);
  expect(mockGetInfo).toHaveBeenCalledWith("file:///cache/poster.pdf");
});

it("answers null when nobody can tell, so the upload still goes", async () => {
  mockGetInfo.mockRejectedValueOnce(new Error("Location isn't readable"));
  await expect(measureFileSize({ uri: "file:///cache/a.pdf" })).resolves.toBeNull();
  mockGetInfo.mockResolvedValueOnce({ exists: false, isDirectory: false });
  await expect(measureFileSize({ uri: "file:///cache/gone.pdf" })).resolves.toBeNull();
});
