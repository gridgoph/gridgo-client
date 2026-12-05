import { screen } from "@testing-library/react-native";

import { ReplacementCard } from "@/components/express/ReplacementCard";
import type * as api from "@/lib/api";
import { acceptFirstOrder } from "@/test/acceptFirstFixtures";
import { refund } from "@/test/refundFixtures";
import { renderScreen } from "@/test/renderScreen";

jest.mock("expo-router", () => ({ useRouter: () => ({ push: jest.fn() }), useFocusEffect: jest.fn() }));
jest.mock("@/lib/api", () => ({ ...jest.requireActual("@/lib/api"), listOrderRefunds: jest.fn(async () => []) }));

const props = { enabled: true, onDisabled: jest.fn(), now: Date.now(), onResult: jest.fn(), refresh: jest.fn() };
function refused(amountMinor: number): api.Order {
  return acceptFirstOrder(
    { state: "cancelled" },
    {
      status: "cancelled",
      fileReplacement: {
        changesLeft: 1,
        locked: false,
        pending: null,
        latest: { id: "replace", shopAnswer: "declined" },
        refund: { id: "refund_1", status: "owed", amountMinor },
      },
    },
  );
}

// Review finding 2: the card follows the parent's refund read, so a QR added elsewhere clears the ask.
it("drops Add receiving QR once the parent's refund read carries a destination, without remounting", async () => {
  const order = refused(3250);
  const ui = await renderScreen(<ReplacementCard order={order} refunds={[refund({ id: "refund_1", destination: null })]} {...props} />);
  expect(await screen.findByRole("button", { name: "Add receiving QR" })).toBeTruthy();
  expect(screen.getByText("Add your receiving QR so GRIDGO can return ₱32.50.")).toBeTruthy();
  await ui.rerender(<ReplacementCard order={order} refunds={[refund({ id: "refund_1" })]} {...props} />);
  expect(screen.queryByRole("button", { name: "Add receiving QR" })).toBeNull();
  expect(screen.getByText(/once Operations sends the refund/)).toBeTruthy();
});

// Review finding 1: a voucher-only order has no money to return and needs no wallet QR.
it("describes a voucher remedy on a zero-cash replacement refund and never asks for a QR", async () => {
  await renderScreen(
    <ReplacementCard
      order={refused(0)}
      refunds={[refund({ id: "refund_1", destination: null, noCashSettlementEligible: true })]}
      {...props}
    />,
  );
  expect(await screen.findByText(/You paid with a voucher, so no money is sent back/)).toBeTruthy();
  expect(screen.queryByText(/₱0\.00/)).toBeNull();
  expect(screen.queryByRole("button", { name: "Add receiving QR" })).toBeNull();
});
