import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";

import { useCart } from "@/store/cart";
import { usePickerResume } from "@/store/pickerResume";
import { ResumeSlot } from "@/test/pickerResumeHarness";
import { renderScreen } from "@/test/renderScreen";

const mockPush = jest.fn();
jest.mock("expo-router", () => {
  const { useEffect } = jest.requireActual("react");
  return {
    useRouter: () => ({ push: mockPush, replace: jest.fn() }),
    useFocusEffect: (effect: () => void | (() => void)) => useEffect(effect, [effect]),
  };
});

const RECORD = {
  kind: "checkout_receipt" as const, cartId: "cart_1", cartVersion: 4, reference: "7310000130001",
  askedMinor: 61100, qrMinor: null, attemptId: "pick_1", userId: "u1", at: Date.now(),
};
const basket = () => useCart.setState({ cart: { id: "cart_1", state: "draft", version: 4, lines: [] } as never });

beforeEach(() => {
  mockPush.mockClear();
  useCart.setState({ hydrated: true, cartId: "cart_1", cart: null });
  usePickerResume.setState({ owner: "u1", attempt: null, offer: null, offerOrder: null, recovered: null, checkout: null, checkoutOffer: null });
});

it("returns to checkout with the receipt once the basket is read", async () => {
  usePickerResume.setState({ recovered: { ...RECORD, assets: [] } });
  await renderScreen(<ResumeSlot />);
  expect(mockPush).not.toHaveBeenCalled();
  await act(async () => basket());
  await waitFor(() => expect(mockPush).toHaveBeenCalledWith("/checkout"));
  expect(mockPush).toHaveBeenCalledTimes(1);
  expect(usePickerResume.getState().checkout).toMatchObject({ cartId: "cart_1" });
});

it("says the receipt was not added, goes nowhere by itself, and one tap opens checkout", async () => {
  usePickerResume.setState({ checkoutOffer: RECORD });
  await renderScreen(<ResumeSlot />);
  expect(screen.queryByText("Finish your order")).toBeNull();
  await act(async () => basket());
  expect(screen.getByText("Your payment receipt was not added. Add it again.")).toBeTruthy();
  expect(mockPush).not.toHaveBeenCalled();

  await fireEvent.press(screen.getByText("Finish your order"));
  await waitFor(() => expect(mockPush).toHaveBeenCalledWith("/checkout"));
  expect(usePickerResume.getState()).toMatchObject({ checkoutOffer: null, checkout: { reference: "7310000130001", assets: [] } });
});
