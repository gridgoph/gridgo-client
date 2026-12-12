import * as api from "@/lib/api";
import { useExpressKnock } from "@/store/expressKnock";
import { knockCard, minutesFromNow, seedKnockMap, waitingKnock } from "@/test/knockFixtures";

jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  discardExpressDraft: jest.fn(async () => undefined),
  createExpressDraft: jest.fn(),
  createExpressKnock: jest.fn(),
  readExpressKnock: jest.fn(),
}));

it("sends one knock for a double tap", async () => {
  let land: (value: api.ExpressDraft) => void = () => undefined;
  jest.mocked(api.createExpressDraft).mockImplementation(() => new Promise((resolve) => (land = resolve)));
  jest.mocked(api.createExpressKnock).mockResolvedValue({ knock: waitingKnock(), nextKnockAt: minutesFromNow(15), knocksLeftToday: 2 });
  const card = knockCard();
  seedKnockMap(card);
  const first = useExpressKnock.getState().knock(card, null);
  const second = useExpressKnock.getState().knock(card, null);
  land({ cartId: "cart_knock" } as api.ExpressDraft);
  await Promise.all([first, second]);
  expect(api.createExpressDraft).toHaveBeenCalledTimes(1);
  expect(api.createExpressKnock).toHaveBeenCalledTimes(1);
  expect(useExpressKnock.getState().records.dara?.knock?.status).toBe("waiting");
  expect(useExpressKnock.getState().sending).toBeNull();
});

it("keeps the limits a too-soon refusal sends, and spends no draft", async () => {
  jest.mocked(api.createExpressDraft).mockResolvedValue({ cartId: "cart_2" } as api.ExpressDraft);
  jest.mocked(api.createExpressKnock).mockRejectedValue(new api.ApiError(409, { error: "knock_too_soon", nextKnockAt: minutesFromNow(9), knocksLeftToday: 1 }));
  const card = knockCard();
  seedKnockMap(card);
  await useExpressKnock.getState().knock(card, null);
  expect(useExpressKnock.getState().records.dara).toMatchObject({ knocksLeftToday: 1 });
  expect(api.discardExpressDraft).toHaveBeenCalledWith("cart_2");
  expect(useExpressKnock.getState().errors.dara).toBeUndefined();
});
