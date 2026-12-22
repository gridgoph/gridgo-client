import { Platform } from "react-native";

import { getFileSystemLegacyNative } from "@/lib/nativeModules";
import { uploadSignature } from "@/lib/signatureUpload";
import { startUpload } from "@/lib/upload/send";
import { storedArtwork } from "@/test/artworkFixtures";

jest.mock("@/lib/nativeModules", () => ({ getFileSystemLegacyNative: jest.fn() }));
jest.mock("@/lib/upload/send", () => ({ startUpload: jest.fn() }));

const ink = { width: 120, height: 90, strokes: [[{ x: 10, y: 60 }, { x: 90, y: 40 }]] };
const writeAsStringAsync = jest.fn();
const deleteAsync = jest.fn();
const fs = { cacheDirectory: "file:///test/", EncodingType: { Base64: "base64" }, writeAsStringAsync, deleteAsync };
const os = Platform.OS;

beforeEach(() => {
  jest.clearAllMocks();
  if (os === "web") Object.defineProperty(Platform, "OS", { configurable: true, get: () => "ios" });
  writeAsStringAsync.mockResolvedValue(undefined);
  deleteAsync.mockResolvedValue(undefined);
  (getFileSystemLegacyNative as jest.Mock).mockReturnValue(fs);
});
afterEach(() => {
  if (os === "web") Object.defineProperty(Platform, "OS", { configurable: true, get: () => os });
});

it("removes only the temporary signature PNG after the upload has finished", async () => {
  jest.mocked(startUpload).mockReturnValueOnce({
    key: "test", done: Promise.resolve(storedArtwork({ fileId: "ink" })), cancel: jest.fn(),
  });
  await expect(uploadSignature(ink)).resolves.toBe("ink");
  const uri = writeAsStringAsync.mock.calls[0][0];
  expect(uri).toMatch(/^file:\/\/\/test\/signature-\d+\.png$/);
  expect(startUpload).toHaveBeenCalledWith(expect.objectContaining({ uri, mimeType: "image/png" }), "approval_signature");
  expect(deleteAsync).toHaveBeenCalledWith(uri, { idempotent: true });
});

it("cancels before sending if a session ends during the native cache write", async () => {
  const controller = new AbortController();
  writeAsStringAsync.mockImplementationOnce(async () => controller.abort());
  await expect(uploadSignature(ink, controller.signal)).rejects.toThrow("signature_missing");
  expect(startUpload).not.toHaveBeenCalled();
  expect(deleteAsync).toHaveBeenCalledWith(writeAsStringAsync.mock.calls[0][0], { idempotent: true });
});

it("cancels a running upload on account change and removes its cache file on failure", async () => {
  const controller = new AbortController();
  const cancel = jest.fn();
  let fail!: (error: Error) => void;
  jest.mocked(startUpload).mockReturnValueOnce({
    key: "private", cancel, done: new Promise((_, reject) => { fail = reject; }),
  });
  const result = uploadSignature(ink, controller.signal);
  await Promise.resolve();
  controller.abort();
  fail(new Error("cancelled"));
  await expect(result).rejects.toThrow("cancelled");
  expect(cancel).toHaveBeenCalledTimes(1);
  expect(deleteAsync).toHaveBeenCalledWith(writeAsStringAsync.mock.calls[0][0], { idempotent: true });
});
