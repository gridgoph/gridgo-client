import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";

import SampleBatchScreen from "@/app/samples/[id]";
import { renderScreen } from "@/test/renderScreen";
import { approvedBatch, expiredBatch } from "@/test/sampleBatch";
import { voucherCart } from "@/test/checkoutVoucherHarness";
import { useCart } from "@/store/cart";
import { useSampleBatches } from "@/store/sampleBatches";

/** "Order the batch now" opens the batch in its own basket and goes to checkout (gridgo-api#222). */

const mockPush = jest.fn();

jest.mock("expo-router", () => ({
  useRouter: () => ({ push: mockPush, replace: jest.fn(), back: jest.fn() }),
  useLocalSearchParams: () => ({ id: "sbd_1" }),
  useFocusEffect: (effect: () => void) => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { useEffect } = require("react");
    useEffect(effect, [effect]);
  },
}));

jest.mock("@/lib/api", () => {
  const actual = jest.requireActual("@/lib/api");
  return { ...actual, getSampleBatch: jest.fn(), createSampleBatchCart: jest.fn() };
});

// eslint-disable-next-line @typescript-eslint/no-require-imports
const api = require("@/lib/api");

beforeEach(() => {
  useSampleBatches.getState().reset();
  useCart.getState().reset();
});

it("orders the batch at the held price while the hold lasts", async () => {
  api.getSampleBatch.mockResolvedValue(approvedBatch());
  api.createSampleBatchCart.mockResolvedValue({ ...voucherCart(), id: "cart_batch" });
  await renderScreen(<SampleBatchScreen />);

  fireEvent.press(await screen.findByRole("button", { name: "Order the batch at the held price" }));

  await waitFor(() => expect(mockPush).toHaveBeenCalledWith("/checkout"));
  expect(api.createSampleBatchCart).toHaveBeenCalledWith("sbd_1", { pricing: "held", quantity: 500 });
  expect(useCart.getState().cartId).toBe("cart_batch");
});

it("dismisses a stale basket question instead of confirming a different price", async () => {
  api.createSampleBatchCart.mockClear();
  const cart = voucherCart();
  useCart.setState({ cartId: cart.id, cart });
  api.getSampleBatch.mockResolvedValue(approvedBatch());
  await renderScreen(<SampleBatchScreen />);
  await fireEvent.press(await screen.findByRole("button", { name: "Order the batch at the held price" }));
  expect(await screen.findByText("Set your basket aside?")).toBeOnTheScreen();
  expect(screen.getByText(/costs ₱2,500.00, plus delivery/)).toBeOnTheScreen();

  api.getSampleBatch.mockResolvedValue(expiredBatch());
  await act(async () => { await useSampleBatches.getState().load("sbd_1"); });

  expect(screen.queryByText("Set your basket aside?")).toBeNull();
  expect(screen.getByText(/price changed/)).toBeOnTheScreen();
  expect(screen.getByRole("button", { name: "Order the batch at today's price" })).toBeEnabled();
  expect(api.createSampleBatchCart).not.toHaveBeenCalled();
  expect(useCart.getState().cartId).toBe(cart.id);
});

it("recovers the current quantity after a failed refresh and waits for the new price", async () => {
  api.getSampleBatch.mockResolvedValue(approvedBatch());
  await renderScreen(<SampleBatchScreen />);
  const up = await screen.findByRole("button", { name: "Increase quantity" });
  api.getSampleBatch.mockRejectedValueOnce(new Error("offline"));
  await fireEvent.press(up);
  expect(screen.getByRole("button", { name: /Order the batch at/ })).toBeDisabled();
  const retry = await screen.findByRole("button", { name: "Try again" });
  expect(screen.queryByRole("button", { name: /Order the batch at/ })).toBeNull();

  api.getSampleBatch.mockResolvedValue(approvedBatch({
    heldPrice: { quantity: 501, clientItemMinor: 260000 },
    currentPrice: { quantity: 501, clientItemMinor: 350000 },
  }));
  await fireEvent.press(retry);
  expect(await screen.findByText("₱2,600.00")).toBeOnTheScreen();
  expect(api.getSampleBatch).toHaveBeenLastCalledWith("sbd_1", 501);
  expect(screen.getByRole("button", { name: /Order the batch at/ })).toBeEnabled();
});
