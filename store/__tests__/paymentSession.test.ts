import type { User } from "@/lib/api";
import {
  useCashPayment,
  useChangePayment,
  useCheckoutPayment,
  useExpressPayment,
  useOrderPayment,
  usePinPayment,
} from "@/store/checkoutPayment";
import { useSession } from "@/store/session";

const user: User = {
  id: "client-A", email: "a@example.test", name: "Ana", role: "client", accountType: "individual",
};
const drafts = [useCashPayment, useChangePayment, useCheckoutPayment, useExpressPayment, useOrderPayment, usePinPayment];

beforeEach(() => {
  useSession.setState({ user, signingOut: false });
  drafts.forEach((draft) => {
    const state = draft.getState();
    state.bind("express");
    state.setReference("QA private reference");
    state.setProof({ ...state.proof, fileId: "private", localUri: "file:///qa-only.png", phase: "stored" });
  });
});
afterEach(() => useSession.setState({ user: null, signingOut: false }));

it.each(["signing out", "switching users"])("forgets all proof images, upload generations and references when %s", (event) => {
  const generations = drafts.map((draft) => draft.getState().generation);
  if (event === "signing out") useSession.setState({ signingOut: true });
  else useSession.setState({ user: { ...user, id: "client-B" } });
  drafts.forEach((draft, index) => {
    const state = draft.getState();
    expect(state.cartId).toBeNull();
    expect(state.proof).toMatchObject({ phase: "empty", fileId: null, localUri: null });
    expect(state.reference).toBe("");
    expect(state.generation).toBeGreaterThan(generations[index]);
  });
});

it("keeps each draft when the same client refreshes their profile", () => {
  useSession.setState({ user: { ...user, name: "Ana M." } });
  drafts.forEach((draft) => expect(draft.getState().reference).toBe("QA private reference"));
});
