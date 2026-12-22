import { Platform, Share } from "react-native";

import { saveSignedInFile } from "@/lib/fileSave";
import { getFileSystemLegacyNative } from "@/lib/nativeModules";
import { invalidatePrivateFiles, privateFileScope } from "@/lib/privateFileScope";

jest.mock("@/lib/nativeModules", () => ({ getFileSystemLegacyNative: jest.fn() }));

const original = Platform.OS;
const request = { url: "https://api.example/statement", headers: { Accept: "application/pdf" } };
const folder = "content://qa";
const select = () => ({ granted: true, directoryUri: folder });
const fs = {
  cacheDirectory: "file:///cache/",
  makeDirectoryAsync: jest.fn(async (_path: string) => undefined),
  deleteAsync: jest.fn(async (_path: string) => undefined),
  downloadAsync: jest.fn(async (_url: string, uri: string) => ({ status: 200, uri })),
  readAsStringAsync: jest.fn(async () => "cHJpdmF0ZQ=="),
  writeAsStringAsync: jest.fn(async () => undefined),
  StorageAccessFramework: {
    requestDirectoryPermissionsAsync: jest.fn(async () => select()),
    createFileAsync: jest.fn(async () => "content://qa/new-statement"),
  },
  EncodingType: { Base64: "base64" },
};
const saf = fs.StorageAccessFramework;
function download(isCurrent = privateFileScope()) {
  return saveSignedInFile(request, "statement.pdf", "application/pdf", isCurrent);
}

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(getFileSystemLegacyNative).mockReturnValue(fs as unknown as ReturnType<typeof getFileSystemLegacyNative>);
  Object.defineProperty(Platform, "OS", { value: "android", configurable: true });
});

afterEach(() => {
  Object.defineProperty(Platform, "OS", { value: original, configurable: true });
  jest.restoreAllMocks();
});

it("uses a distinct temporary folder for identically named documents and cleans up both", async () => {
  const [first, second] = await Promise.all([download(), download()]);
  expect(first).toEqual({ kind: "saved", message: "Saved statement.pdf." });
  expect(second).toEqual(first);
  const paths = fs.downloadAsync.mock.calls.map(([, uri]) => uri);
  expect(new Set(paths).size).toBe(2);
  for (const path of paths) {
    expect(path).toMatch(/^file:\/\/\/cache\/export-[^/]+\/statement\.pdf$/);
    expect(fs.deleteAsync).toHaveBeenCalledWith(path.replace(/statement\.pdf$/, ""), { idempotent: true });
  }
  expect(saf.createFileAsync).toHaveBeenCalledWith(folder, "statement", "application/pdf");
});

it("does not write after a sign-out in Android's folder picker", async () => {
  saf.requestDirectoryPermissionsAsync.mockImplementationOnce(async () => {
    invalidatePrivateFiles();
    return select();
  });
  expect(await download()).toEqual({ kind: "cancelled" });
  expect(fs.readAsStringAsync).not.toHaveBeenCalled();
  expect(saf.createFileAsync).not.toHaveBeenCalled();
  expect(fs.writeAsStringAsync).not.toHaveBeenCalled();
  expect(fs.deleteAsync).toHaveBeenCalledTimes(1);
});

it("drops the file on permission cancellation and cleans a failed or refused download", async () => {
  saf.requestDirectoryPermissionsAsync.mockResolvedValueOnce({ granted: false, directoryUri: "" });
  expect(await download()).toEqual({ kind: "cancelled" });
  fs.downloadAsync.mockRejectedValueOnce(new Error("offline"));
  await expect(download()).rejects.toThrow("offline");
  fs.downloadAsync.mockImplementationOnce(async (_, uri) => ({ status: 403, uri }));
  expect(await download()).toMatchObject({ kind: "refused", status: 403 });
  expect(fs.deleteAsync).toHaveBeenCalledTimes(3);
  expect(saf.createFileAsync).not.toHaveBeenCalled();
});

it("does not present iOS sharing for a stale session or a replaced selection", async () => {
  Object.defineProperty(Platform, "OS", { value: "ios", configurable: true });
  const share = jest.spyOn(Share, "share");
  const stale = privateFileScope();
  invalidatePrivateFiles();
  expect(await download(stale)).toEqual({ kind: "cancelled" });
  expect(fs.downloadAsync).not.toHaveBeenCalled();
  let active = true;
  fs.downloadAsync.mockImplementationOnce(async (_, uri) => {
    active = false;
    return { status: 200, uri };
  });
  expect(await download(privateFileScope(() => active))).toEqual({ kind: "cancelled" });
  expect(share).not.toHaveBeenCalled();
  expect(fs.deleteAsync).toHaveBeenCalledTimes(1);
});

it("keeps the PDF available until iOS sharing finishes and then removes its private copy", async () => {
  Object.defineProperty(Platform, "OS", { value: "ios", configurable: true });
  jest.spyOn(Share, "share").mockImplementationOnce(async (content) => {
    expect(content).toEqual({ url: fs.downloadAsync.mock.calls[0][1], title: "statement.pdf" });
    expect(fs.deleteAsync).not.toHaveBeenCalled();
    return { action: Share.dismissedAction };
  });
  expect(await download()).toEqual({ kind: "cancelled" });
  expect(fs.deleteAsync).toHaveBeenCalledTimes(1);
});
