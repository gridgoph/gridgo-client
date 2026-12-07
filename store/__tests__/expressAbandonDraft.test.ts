import { abandonExpressDraft, draftBody, useExpress } from "@/store/express";
import { seedWhoPrints } from "@/test/whoPrintsFixtures";

jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  createExpressDraft: jest.fn(),
  discardExpressDraft: jest.fn(async () => undefined),
}));

// eslint-disable-next-line @typescript-eslint/no-require-imports
const api = require("@/lib/api");

beforeEach(() => {
  api.createExpressDraft.mockReset();
  api.discardExpressDraft.mockClear();
  useExpress.getState().reset();
});

// Review of #564, finding 3: a draft still being made when the client leaves
// arrives late, after the flow is gone; it is discarded rather than kept.
it("discards a draft that arrives after the client switched away", async () => {
  let answer: (draft: unknown) => void = () => undefined;
  api.createExpressDraft.mockReturnValue(new Promise((resolve) => (answer = resolve)));
  seedWhoPrints({ fareLimit: "any", fulfilment: "pickup" } as never);
  expect(draftBody(useExpress.getState())).not.toBeNull();
  const inFlight = useExpress.getState().refreshDraft();
  expect(useExpress.getState().draft.status).toBe("loading");
  abandonExpressDraft();
  useExpress.getState().reset();
  answer({ cartId: "cart_late", quote: null });
  await inFlight;
  expect(api.discardExpressDraft).toHaveBeenCalledWith("cart_late");
});

it("never discards a group's cart", () => {
  useExpress.setState({ group: { id: "g1" }, draft: { status: "ready", key: "k", draft: { cartId: "cart_group" } as never } });
  abandonExpressDraft();
  expect(api.discardExpressDraft).not.toHaveBeenCalled();
});
