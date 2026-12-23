import * as api from "@/lib/api";
import { resetServerClock } from "@/lib/serverClock";
import { EMPTY_SURVEY_DRAFT } from "@/lib/survey";
import { useSession } from "@/store/session";
import { useSurvey } from "@/store/survey";
import { useVouchers } from "@/store/vouchers";
import { sentSurvey, survey } from "@/test/surveyFixtures";

const ORDER = "ord_survey_1";
const read = (value: api.OrderSurvey | null): api.OrderSurveyRead => ({ survey: value, serverTime: new Date().toISOString() });
const complete = { ...EMPTY_SURVEY_DRAFT, fulfillmentStars: 5, easeStars: 4, priceFeeling: 3 };
const state = useSurvey.getState;
function waitingRead() {
  let resolve!: (answer: api.OrderSurveyRead) => void;
  const promise = new Promise<api.OrderSurveyRead>((done) => { resolve = done; });
  return { promise, resolve };
}

beforeEach(() => {
  resetServerClock(0, false);
  useVouchers.getState().reset();
  state().reset();
  useSurvey.setState({ surveys: { [ORDER]: survey() }, drafts: { [ORDER]: complete } });
  jest.spyOn(useSession.getState(), "refresh").mockResolvedValue(undefined);
  jest.spyOn(useVouchers.getState(), "load").mockResolvedValue(undefined);
});
afterEach(() => jest.restoreAllMocks());

it("keeps a confirmed skip when an earlier GET eventually returns the open invitation", async () => {
  const slow = waitingRead();
  jest.spyOn(api, "getOrderSurvey").mockReturnValueOnce(slow.promise);
  const pending = state().load(ORDER);
  const skipped = survey({ dismissedAt: new Date().toISOString() });
  const skip = jest.spyOn(api, "dismissOrderSurvey").mockResolvedValue(read(skipped));
  const first = state().dismiss(ORDER);
  expect(await state().dismiss(ORDER)).toBe(false);
  expect(await first).toBe(true);
  slow.resolve(read(survey()));
  await pending;
  expect(state().surveys[ORDER]).toEqual(skipped);
  expect(skip).toHaveBeenCalledTimes(1);
  expect(state().drafts[ORDER]).toEqual(complete);
});

it("serializes submission, ignores stale loads and keeps the sent result", async () => {
  const initial = waitingRead();
  const sent = waitingRead();
  const get = jest.spyOn(api, "getOrderSurvey").mockReturnValueOnce(initial.promise);
  const post = jest.spyOn(api, "submitOrderSurvey").mockReturnValueOnce(sent.promise);
  const pending = state().load(ORDER);
  const writing = state().submit(ORDER);
  expect(await state().dismiss(ORDER)).toBe(false);
  expect(await state().submit(ORDER)).toBe(false);
  await state().load(ORDER);
  expect(get).toHaveBeenCalledTimes(1);
  state().setDraft(ORDER, { fulfillmentStars: 1 });
  expect(state().drafts[ORDER].fulfillmentStars).toBe(5);
  sent.resolve(read(sentSurvey()));
  expect(await writing).toBe(true);
  initial.resolve(read(survey()));
  await pending;
  expect(state().surveys[ORDER]?.status).toBe("submitted");
  expect(state().drafts[ORDER]).toBeUndefined();
  expect(post).toHaveBeenCalledTimes(1);
});

it("never sends after expiry, including with only the serverTime offset", async () => {
  useVouchers.setState({ offsetMs: 8 * 86400000 });
  const send = jest.spyOn(api, "submitOrderSurvey");
  const skip = jest.spyOn(api, "dismissOrderSurvey");
  expect(await state().submit(ORDER)).toBe(false);
  expect(await state().dismiss(ORDER)).toBe(false);
  expect(send).not.toHaveBeenCalled();
  expect(skip).not.toHaveBeenCalled();
});

it("preserves answers when a response is not a confirmation for this order", async () => {
  jest.spyOn(api, "submitOrderSurvey")
    .mockResolvedValueOnce(read(sentSurvey({ orderId: "other" })))
    .mockResolvedValueOnce(read(survey()))
    .mockResolvedValueOnce(read(sentSurvey()));
  expect(await state().submit(ORDER)).toBe(false);
  expect(await state().submit(ORDER)).toBe(false);
  expect(state().surveys[ORDER]?.status).toBe("open");
  expect(state().drafts[ORDER]).toEqual(complete);
  expect(state().errors[ORDER]).toBeTruthy();
  expect(await state().submit(ORDER)).toBe(true);
  expect(state().errors[ORDER]).toBeNull();
});

it("ignores earlier reads, removes a revoked answer and discards responses across accounts", async () => {
  const earlier = waitingRead();
  const late = waitingRead();
  jest.spyOn(api, "getOrderSurvey").mockReturnValueOnce(earlier.promise)
    .mockResolvedValueOnce(read(sentSurvey()))
    .mockRejectedValueOnce(new api.ApiError(404, { error: "order_not_found" }))
    .mockReturnValueOnce(late.promise);
  const slow = state().load(ORDER);
  await state().load(ORDER);
  earlier.resolve(read(survey()));
  await slow;
  expect(state().surveys[ORDER]?.status).toBe("submitted");
  await state().load(ORDER);
  expect(state().surveys[ORDER]).toBeUndefined();
  expect(state().status[ORDER]).toBe("unavailable");
  expect(state().drafts[ORDER]).toBeUndefined();
  const pending = state().load(ORDER);
  state().reset();
  late.resolve(read(sentSurvey()));
  await pending;
  expect(state().surveys).toEqual({});
});
