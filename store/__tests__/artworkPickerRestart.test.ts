import AsyncStorage from "@react-native-async-storage/async-storage";

import * as api from "@/lib/api";
import { setLiveOwner } from "@/lib/live";
import { useArtworkAttachments } from "@/store/artworkAttachments";
import { useCart } from "@/store/cart";
import { usePickerResume } from "@/store/pickerResume";

/** A regular order's artwork, picked while Android ended the app behind the picker. */

const mockNative = { pick: jest.fn(), takeResult: jest.fn(), clearPending: jest.fn(async () => undefined), discard: jest.fn(async (_uri: string) => undefined) };
jest.mock("@/lib/expressPicker", () => ({ ...jest.requireActual("@/lib/expressPicker"), androidPicker: () => mockNative,
  discardPickerCopy: (uri: string) => { void mockNative.discard(uri); } }));
jest.mock("@/lib/api", () => ({ ...jest.requireActual("@/lib/api"), updateCartLine: jest.fn(), uploadFile: jest.fn(), getFile: jest.fn() }));

const KEY = "gridgo.client.pickerResume.v1";
const COPY = "file:///data/user/0/ph.gridgo.client/cache/gridgo-picker/pick123.tmp";
const PICKED = { uri: COPY, name: "flyer.pdf", mimeType: "application/pdf", size: 4000 };
const resume = () => usePickerResume.getState();

function signIn(owner: string | null) {
  setLiveOwner(owner);
  resume().setOwner(owner);
}

/** The picker is open on `cline_1` when the process ends; the same account comes back. */
async function killedBehindArtworkPicker(replaces?: string, backAs = "u1") {
  mockNative.pick.mockReturnValue(new Promise(() => undefined));
  if (replaces) void useArtworkAttachments.getState().replace("cline_1", replaces);
  else void useArtworkAttachments.getState().pick("cline_1");
  for (let turn = 0; turn < 50 && !mockNative.pick.mock.calls.length; turn += 1) await new Promise((done) => setTimeout(done, 2));
  expect(mockNative.pick).toHaveBeenCalledTimes(1);
  const attemptId = mockNative.pick.mock.calls[0][0] as string;
  setLiveOwner(null);
  usePickerResume.setState({ owner: null, attempt: null, recovered: null, artwork: null });
  signIn(backAs);
  return attemptId;
}

beforeEach(async () => {
  await AsyncStorage.clear();
  jest.clearAllMocks();
  useArtworkAttachments.getState().reset();
  useCart.setState({ cartId: "cart_1", cart: { id: "cart_1", lines: [{ id: "cline_1", artworkFileId: null, artworkLinks: [], artworkAttachments: [] }] } as never });
  signIn(null);
  signIn("u1");
});

it("hands the returned file to the same item, once", async () => {
  const attemptId = await killedBehindArtworkPicker("file_old");
  mockNative.takeResult.mockResolvedValue({ canceled: false, assets: [PICKED] });
  await resume().load();
  expect(mockNative.takeResult).toHaveBeenCalledWith(attemptId);
  expect(await AsyncStorage.getItem(KEY)).toBeNull();
  expect(resume().openRecovered()).toMatchObject({ kind: "artwork", lineId: "cline_1", replaces: "file_old", assets: [PICKED] });
  expect(resume().takeArtwork("cline_other")).toBeNull();
  expect(resume().takeArtwork("cline_1")).toMatchObject({ assets: [PICKED] });
  expect(resume().takeArtwork("cline_1")).toBeNull();
});

it("says so when Android could not read the file", async () => {
  await killedBehindArtworkPicker();
  mockNative.takeResult.mockResolvedValue({ failed: true });
  await resume().load();
  resume().openRecovered();
  const back = resume().takeArtwork("cline_1");
  expect(back?.assets).toEqual([]);
  await useArtworkAttachments.getState().addPicked("cline_1", back!.assets);
  expect(useArtworkAttachments.getState().notice.cline_1).toMatch(/could not be read/);
});

it("stays quiet when the picker was cancelled, or another account came back", async () => {
  await killedBehindArtworkPicker();
  mockNative.takeResult.mockResolvedValue({ canceled: true });
  await resume().load();
  expect(resume().recovered).toBeNull();
  expect(await AsyncStorage.getItem(KEY)).toBeNull();

  jest.clearAllMocks();
  await killedBehindArtworkPicker(undefined, "u2");
  await resume().load();
  expect(mockNative.takeResult).not.toHaveBeenCalled();
  expect(resume().recovered).toBeNull();
});

it("uploads a recovered file onto the item and removes the phone's copy", async () => {
  jest.mocked(api.uploadFile).mockReturnValue({ done: Promise.resolve({ fileId: "file_1", artworkCheck: { status: "passed" } }), cancel: jest.fn() } as never);
  jest.mocked(api.updateCartLine).mockResolvedValue({ id: "cart_1", lines: [] } as never);
  await useArtworkAttachments.getState().addPicked("cline_1", [PICKED]);
  expect(api.uploadFile).toHaveBeenCalledTimes(1);
  expect(api.updateCartLine).toHaveBeenCalledWith("cart_1", "cline_1", expect.objectContaining({ artworkAttachments: [{ kind: "file", fileId: "file_1" }] }));
  expect(mockNative.discard).toHaveBeenCalledWith(COPY);
});

it("drops a file that comes back after the account changed", async () => {
  let answer: (value: unknown) => void = () => undefined;
  mockNative.pick.mockReturnValue(new Promise((done) => { answer = done; }));
  const picking = useArtworkAttachments.getState().pick("cline_1");
  for (let turn = 0; turn < 50 && !mockNative.pick.mock.calls.length; turn += 1) await new Promise((done) => setTimeout(done, 2));
  useArtworkAttachments.getState().reset();
  answer({ canceled: false, assets: [PICKED] });
  await picking;
  expect(api.uploadFile).not.toHaveBeenCalled();
  expect(mockNative.discard).toHaveBeenCalledWith(COPY);
});
