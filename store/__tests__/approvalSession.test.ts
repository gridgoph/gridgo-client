import type { User } from "@/lib/api";
import { pickImage, type PickedImage } from "@/lib/pickImage";
import { uploadSignature } from "@/lib/signatureUpload";
import { startUpload } from "@/lib/upload/send";
import { useApproval } from "@/store/approval";
import { useArtworkRights } from "@/store/artworkRights";
import { useSession } from "@/store/session";
import { storedArtwork } from "@/test/artworkFixtures";

jest.mock("@/lib/pickImage", () => ({ pickImage: jest.fn() }));
jest.mock("@/lib/signatureUpload", () => ({ uploadSignature: jest.fn() }));
jest.mock("@/lib/upload/send", () => ({ ...jest.requireActual("@/lib/upload/send"), startUpload: jest.fn() }));

const user: User = {
  id: "client-A", email: "a@example.test", name: "Ana", role: "client", accountType: "individual",
};
const scope = "order:shared-key";
const ink = { width: 280, height: 180, strokes: [[{ x: 16, y: 80 }, { x: 221, y: 50 }]] };
const photo = { asset: { uri: "file://local.png", name: "local.png", mimeType: "image/png" } };
const changeClient = () => useSession.setState({ user: { ...user, id: "client-B" } });

beforeEach(() => {
  jest.mocked(uploadSignature).mockReset();
  jest.mocked(pickImage).mockReset();
  jest.mocked(startUpload).mockReset();
  useApproval.setState({ drafts: {}, samplePhotos: {}, uploaded: {} });
  useArtworkRights.setState({ agreed: {} });
  useSession.setState({ user, signingOut: false });
  useArtworkRights.getState().setAgreed("express", true);
  useApproval.getState().sign(scope, "current", ink);
  useApproval.getState().approve("cart:a", "1");
});
afterEach(() => useSession.setState({ user: null, signingOut: false }));

it.each(["sign out", "switch clients"])("forgets rights, signatures and photo IDs on %s", async (action) => {
  jest.mocked(uploadSignature).mockResolvedValueOnce("private-signature");
  await useApproval.getState().signatureFileId(scope);
  useApproval.setState({ samplePhotos: {
    [scope]: { phase: "stored", localUri: photo.asset.uri, fileId: "private-photo", fileName: "photo", error: null },
  } });
  if (action === "sign out") useSession.setState({ signingOut: true });
  else changeClient();
  expect(useArtworkRights.getState().agreed).toEqual({});
  expect(Object.keys(useApproval.getState().uploaded)).toHaveLength(0);
  expect(Object.keys(useApproval.getState().samplePhotos)).toHaveLength(0);
  expect(Object.keys(useApproval.getState().drafts)).toHaveLength(0);
});

it("retains the same client's approved version and reuses its stored file on retry", async () => {
  jest.mocked(uploadSignature).mockResolvedValueOnce("signature");
  await useApproval.getState().signatureFileId(scope);
  useSession.setState({ user: { ...user, name: "Ana M" } });
  expect(useArtworkRights.getState().agreed.express).toBe(true);
  expect(useApproval.getState().drafts[scope].reviewed).toBe("current");
  await expect(useApproval.getState().signatureFileId(scope)).resolves.toBe("signature");
  expect(uploadSignature).toHaveBeenCalledTimes(1);
});

it("does not begin a previous client’s photo upload when the picker returns", async () => {
  let finish!: (value: PickedImage) => void;
  jest.mocked(pickImage).mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
  const pending = useApproval.getState().pickSamplePhoto(scope);
  changeClient();
  finish(photo);
  await pending;
  expect(startUpload).not.toHaveBeenCalled();
  expect(useApproval.getState().samplePhotos).toEqual({});
});

it("cancels an active sample transfer and discards its late response", async () => {
  const cancel = jest.fn();
  let finish!: (file: ReturnType<typeof storedArtwork>) => void;
  jest.mocked(startUpload).mockReturnValueOnce({
    key: "A", cancel, done: new Promise((resolve) => { finish = resolve; }),
  });
  jest.mocked(pickImage).mockResolvedValueOnce(photo);
  const pending = useApproval.getState().pickSamplePhoto(scope);
  await Promise.resolve();
  expect(useApproval.getState().samplePhotos[scope].phase).toBe("sending");
  changeClient();
  finish(storedArtwork({ fileId: "private-photo" }));
  await pending;
  expect(cancel).toHaveBeenCalledTimes(1);
  expect(useApproval.getState().samplePhotos).toEqual({});
});

it("ignores a late signature result even if the new client uses the same draft key", async () => {
  let finish!: (id: string) => void;
  jest.mocked(uploadSignature).mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
  const pending = useApproval.getState().signatureFileId(scope);
  changeClient();
  useApproval.getState().sign(scope, "current", ink);
  finish("private-signature");
  await expect(pending).rejects.toThrow("signature_missing");
  expect(useApproval.getState().uploaded).toEqual({});
});
