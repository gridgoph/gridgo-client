import { getCancellationQuote, type CancellationQuote } from "@/lib/api";
import { pickImage, type PickedImage } from "@/lib/pickImage";
import { useRefundDraft } from "@/store/refundDraft";
import { useSession } from "@/store/session";
import { cancellationQuote } from "@/test/cancellationQuote";

jest.mock("@/lib/api", () => ({ ...jest.requireActual("@/lib/api"), getCancellationQuote: jest.fn() }));
jest.mock("@/lib/pickImage", () => ({ ...jest.requireActual("@/lib/pickImage"), pickImage: jest.fn() }));

const draft = useRefundDraft.getState;
const stored = { key: "qr", phase: "stored" as const, fileName: "qa.png", localUri: "qa", fileId: "qa", progress: 1, error: null };
beforeEach(() => {
  draft().reset();
  draft().bind("request:one");
  useRefundDraft.setState({ qr: stored, evidence: [stored], provider: "gcash", accountName: "QA", ownershipConfirmed: true });
});

it("forgets private evidence, the receiving QR, name and confirmed ownership as soon as sign-out starts", () => {
  useSession.setState({ signingOut: false });
  useSession.setState({ signingOut: true });
  expect(draft()).toMatchObject({ scope: null, qr: null, evidence: [], accountName: "", ownershipConfirmed: false });
  useSession.setState({ signingOut: false });
});

it("preserves an unchanged destination but requires confirmation of a different bank, name or image", async () => {
  draft().setProvider("gcash");
  jest.mocked(pickImage).mockResolvedValueOnce(null);
  await draft().pickQr();
  expect(draft().ownershipConfirmed).toBe(true);
  draft().setProvider("maya");
  expect(draft().ownershipConfirmed).toBe(false);
  draft().setOwnershipConfirmed(true);
  draft().setAccountName("Second");
  expect(draft().ownershipConfirmed).toBe(false);
  draft().setOwnershipConfirmed(true);
  jest.mocked(pickImage).mockResolvedValueOnce({ error: "Unreadable" });
  await draft().pickQr();
  expect(draft()).toMatchObject({ qr: { phase: "failed" }, ownershipConfirmed: false });
});

it("ignores a picker and a quote from a closed draft, including when it reopens on the same order", async () => {
  let done!: (result: PickedImage) => void;
  jest.mocked(pickImage).mockReturnValueOnce(new Promise((resolve) => { done = resolve; }));
  jest.mocked(getCancellationQuote).mockResolvedValueOnce(cancellationQuote());
  const image = draft().pickQr();
  const quote = draft().requote("one", null);
  draft().reset();
  draft().bind("request:one");
  done({ error: "Old file picker" });
  await Promise.all([image, quote]);
  expect(draft()).toMatchObject({ qr: null, quote: { phase: "idle" }, quoteNotice: null });
});

it("uses only the most recent cancellation quote and rejects a different order", async () => {
  let done!: (result: CancellationQuote) => void;
  jest.mocked(getCancellationQuote)
    .mockReturnValueOnce(new Promise((resolve) => { done = resolve; }))
    .mockResolvedValueOnce(cancellationQuote({ quoteToken: "new" }));
  const old = draft().loadQuote("one");
  await draft().loadQuote("one");
  done(cancellationQuote({ quoteToken: "old" }));
  expect(await old).toBeNull();
  expect(await draft().loadQuote("two")).toBeNull();
  expect(draft().quote).toMatchObject({ phase: "ready", quote: { quoteToken: "new" } });
});

it("retries a receiving account edit with the same key only for its reviewed version", () => {
  const key = draft().keyForSend(3);
  expect(draft().keyForSend(3)).toBe(key);
  expect(draft().keyForSend(4)).not.toBe(key);
});
