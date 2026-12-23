import { pickImage, type PickedImage } from "@/lib/pickImage";
import { uploadImage } from "@/lib/imageUpload";
import { useProblemReport } from "@/store/problemReport";
import { useSession } from "@/store/session";

jest.mock("@/lib/pickImage", () => ({ ...jest.requireActual("@/lib/pickImage"), pickImage: jest.fn() }));
jest.mock("@/lib/imageUpload", () => ({ ...jest.requireActual("@/lib/imageUpload"), uploadImage: jest.fn() }));

const draft = useProblemReport.getState;
beforeEach(() => {
  draft().reset();
  jest.clearAllMocks();
});

it("clears private photos at sign-out and ignores the previous account's picker result", async () => {
  useSession.setState({ signingOut: false });
  useProblemReport.setState({
    orderId: "same",
    photos: [{ key: "first", phase: "stored", fileName: "qa.png", localUri: "private", fileId: "file", progress: 1, error: null }],
  });
  let resolve!: (result: PickedImage) => void;
  jest.mocked(pickImage).mockReturnValueOnce(new Promise((done) => { resolve = done; }));
  const previous = draft().addPhoto("same");
  await draft().addPhoto("same");
  expect(pickImage).toHaveBeenCalledTimes(1);
  useSession.setState({ signingOut: true });
  expect(draft()).toMatchObject({ orderId: null, photos: [], picking: false });
  useSession.setState({ signingOut: false });
  jest.mocked(pickImage).mockResolvedValueOnce(null);
  await draft().addPhoto("same");
  resolve({ asset: { uri: "private", name: "qa.png", mimeType: "image/png" } });
  await previous;
  expect(uploadImage).not.toHaveBeenCalled();
  expect(draft().photos).toEqual([]);
});

it("leaves the current order's selection intact when an earlier picker returns", async () => {
  let resolve!: (result: PickedImage) => void;
  jest.mocked(pickImage).mockReturnValueOnce(new Promise((done) => { resolve = done; }))
    .mockResolvedValueOnce({ error: "Current file" });
  const previous = draft().addPhoto("first");
  await draft().addPhoto("second");
  resolve({ error: "Old file" });
  await previous;
  expect(draft()).toMatchObject({ orderId: "second", picking: false, photos: [{ error: "Current file" }] });
});
