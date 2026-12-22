import { ApiError } from "@/lib/api";
import { useSampleBatches } from "@/store/sampleBatches";
import { approvedBatch, expiredBatch, sampleBatch } from "@/test/sampleBatch";

jest.mock("@/lib/api", () => {
  const actual = jest.requireActual("@/lib/api");
  return {
    ...actual,
    getSampleBatch: jest.fn(),
    listSampleBatches: jest.fn(),
    approveSampleBatch: jest.fn(),
    rejectSampleBatch: jest.fn(),
    cancelSampleBatch: jest.fn(),
    createSampleBatchCart: jest.fn(),
  };
});

// eslint-disable-next-line @typescript-eslint/no-require-imports
const api = require("@/lib/api");

beforeEach(() => {
  jest.clearAllMocks();
  useSampleBatches.getState().reset();
});

/** The sample decisions and the batch order, as the store sends them (gridgo-api#222). */
describe("useSampleBatches", () => {
  it("rejects with the reason and what happens next", async () => {
    const rejected = sampleBatch({
      status: "rejected",
      rejection: { version: 1, reason: "Too dark", next: "resample", at: "2026-11-02T00:00:00.000Z" },
    });
    api.rejectSampleBatch.mockResolvedValue(rejected);

    await expect(useSampleBatches.getState().reject("sbd_1", "Too dark", "resample")).resolves.toBe(true);
    expect(api.rejectSampleBatch).toHaveBeenCalledWith("sbd_1", { reason: "Too dark", next: "resample" });
    expect(useSampleBatches.getState().byId.sbd_1?.status).toBe("rejected");
  });

  it("cancels the draft", async () => {
    api.cancelSampleBatch.mockResolvedValue(sampleBatch({ status: "cancelled" }));
    await expect(useSampleBatches.getState().cancel("sbd_1")).resolves.toBe(true);
    expect(useSampleBatches.getState().byId.sbd_1?.status).toBe("cancelled");
  });

  it("explains an ended hold and re-reads the batch at the chosen quantity", async () => {
    api.createSampleBatchCart.mockRejectedValue(
      new ApiError(409, { error: "sample_hold_expired", details: { heldUntil: "2026-11-01T00:00:00.000Z" } }),
    );
    api.getSampleBatch.mockResolvedValue(expiredBatch());

    await expect(useSampleBatches.getState().orderBatch("sbd_1", "held", 750)).resolves.toBeNull();
    expect(useSampleBatches.getState().actionError).toBe(
      "The held price has ended. You can still order this batch at today's price.",
    );
    expect(api.getSampleBatch).toHaveBeenCalledWith("sbd_1", 750);
    expect(useSampleBatches.getState().busy).toBeNull();
  });

  it("returns the batch basket at the price asked for", async () => {
    api.createSampleBatchCart.mockResolvedValue({ id: "cart_batch" });
    await expect(useSampleBatches.getState().orderBatch("sbd_1", "current", 500)).resolves.toEqual({ id: "cart_batch" });
    expect(api.createSampleBatchCart).toHaveBeenCalledWith("sbd_1", { pricing: "current", quantity: 500 });
  });

  it("keeps a quantity preview the list would otherwise overwrite", async () => {
    const preview = approvedBatch({ heldPrice: { quantity: 1000, clientItemMinor: 400000 } });
    useSampleBatches.setState({ byId: { sbd_1: preview } });
    api.listSampleBatches.mockResolvedValue([approvedBatch()]);
    await useSampleBatches.getState().loadList();
    expect(useSampleBatches.getState().byId.sbd_1?.heldPrice?.quantity).toBe(1000);
  });
});

describe("sample refresh boundaries", () => {
  it("does not replace the most recent quote with a slower answer or error", async () => {
    const { load } = useSampleBatches.getState();
    let finish!: (data: unknown) => void;
    let fail!: (error: Error) => void;
    api.getSampleBatch
      .mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }))
      .mockReturnValueOnce(new Promise((_, reject) => { fail = reject; }))
      .mockResolvedValueOnce(approvedBatch({ heldPrice: { quantity: 7, clientItemMinor: 42000 } }));
    const early = load("sbd_1", 5);
    const middle = load("sbd_1", 6);
    await load("sbd_1", 7);
    finish(approvedBatch());
    fail(new Error("connection lost"));
    await Promise.all([early, middle]);
    expect(useSampleBatches.getState().byId.sbd_1.heldPrice?.quantity).toBe(7);
    expect(useSampleBatches.getState().readError.sbd_1).toBeNull();
  });

  it("applies an expired hold even though the draft version did not change", async () => {
    const preview = approvedBatch({ heldPrice: { quantity: 8, clientItemMinor: 60000 } });
    useSampleBatches.setState({ byId: { sbd_1: preview } });
    api.listSampleBatches.mockResolvedValueOnce([expiredBatch({ currentPrice: null, canOrderAtCurrentPrice: false })]);
    await useSampleBatches.getState().loadList();
    expect(useSampleBatches.getState().byId.sbd_1).toMatchObject({
      canOrderAtHeldPrice: false, canOrderAtCurrentPrice: false, currentPrice: null, holdExpired: true,
    });
  });

  it("keeps a decision when older list and detail requests finish", async () => {
    const { approve, loadList, load } = useSampleBatches.getState();
    let finishList!: (data: unknown) => void;
    let finishDetail!: (data: unknown) => void;
    api.listSampleBatches.mockReturnValueOnce(new Promise((resolve) => { finishList = resolve; }));
    api.getSampleBatch.mockReturnValueOnce(new Promise((resolve) => { finishDetail = resolve; }));
    const requests = [loadList(), load("sbd_1")];
    api.approveSampleBatch.mockResolvedValueOnce(approvedBatch({ version: 2 }));
    expect(await approve("sbd_1", "qa")).toBe(true);
    finishList([sampleBatch()]);
    finishDetail(sampleBatch());
    await Promise.all(requests);
    expect(useSampleBatches.getState().byId.sbd_1.status).toBe("approved");
    expect(useSampleBatches.getState().list?.[0].status).toBe("approved");
  });

  it("discards previous-account reads, decisions and carts without unlocking a new decision", async () => {
    const { approve, cancel, orderBatch, reset, loadList } = useSampleBatches.getState();
    api.listSampleBatches.mockResolvedValueOnce([approvedBatch()]);
    api.approveSampleBatch.mockResolvedValueOnce(approvedBatch());
    api.createSampleBatchCart.mockResolvedValueOnce({ id: "old-cart" });
    let finish!: (data: unknown) => void;
    api.cancelSampleBatch.mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
    const rows = loadList();
    const decision = approve("sbd_1", "photo");
    reset();
    const basket = orderBatch("sbd_1", "held", 500);
    reset();
    const active = cancel("sbd_2");
    await rows;
    expect(await decision).toBe(false);
    expect(await basket).toBeNull();
    expect(useSampleBatches.getState()).toMatchObject({ list: null, busy: "cancel", actionId: "sbd_2" });
    expect(useSampleBatches.getState().byId.sbd_1).toBeUndefined();
    finish(sampleBatch({ id: "sbd_2", status: "cancelled" }));
    expect(await active).toBe(true);
  });
});

it.each([403, 404])("stops showing a previously available sample on %i", async (status) => {
  const draft = approvedBatch();
  useSampleBatches.setState({ list: [draft], byId: { sbd_1: draft } });
  api.getSampleBatch.mockRejectedValueOnce(new ApiError(status, { error: "sample_batch_not_found" }));
  await useSampleBatches.getState().load("sbd_1");
  expect(useSampleBatches.getState().list).toEqual([]);
  expect(useSampleBatches.getState().byId.sbd_1).toBeUndefined();
  expect(useSampleBatches.getState().readError.sbd_1).toMatch(/My samples/);
});
