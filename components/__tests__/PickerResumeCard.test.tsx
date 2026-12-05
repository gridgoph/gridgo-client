import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, screen, waitFor } from "@testing-library/react-native";

import * as api from "@/lib/api";
import { invalidate } from "@/lib/live";
import { resetServerClock } from "@/lib/serverClock";
import { usePickerResume } from "@/store/pickerResume";
import { acceptedOrder, QR_OPTION } from "@/test/acceptFirstFixtures";
import { killedBehindPicker, RESUME_KEY, ResumeSlot } from "@/test/pickerResumeHarness";
import { renderScreen } from "@/test/renderScreen";

const mockPush = jest.fn();
jest.mock("expo-router", () => {
  const { useEffect } = jest.requireActual("react");
  return {
    useRouter: () => ({ push: mockPush, replace: jest.fn() }),
    useFocusEffect: (effect: () => void | (() => void)) => useEffect(effect, [effect]),
  };
});
jest.mock("@/lib/api", () => ({ ...jest.requireActual("@/lib/api"), getOrder: jest.fn() }));

// gridgo-client#548. No presses in this file: the tap is in PickerResumeCard-open.test.tsx.

const CASH = { method: "cash_at_pickup" as const, available: true, reason: null };
const paidOrder = () => {
  const order = acceptedOrder([QR_OPTION]);
  return {
    ...order,
    state: "initial_payment_review",
    expressOrder: { ...order.expressOrder!, payment: { ...order.expressOrder!.payment!, status: "submitted" } },
  } as api.Order;
};

beforeEach(() => {
  resetServerClock(0, true);
  mockPush.mockReset();
  jest.mocked(api.getOrder).mockReset();
});

it("offers the payment on Home with GRIDGO's time left, and goes nowhere by itself", async () => {
  jest.mocked(api.getOrder).mockResolvedValue(acceptedOrder([CASH, QR_OPTION]));
  await killedBehindPicker();
  await renderScreen(<ResumeSlot />);

  expect(await screen.findByText("Finish paying for your Express order")).toBeTruthy();
  expect(screen.getByText(/^Pay within 4:\d\d\. The screenshot you chose did not come through\. Add it again\.$/)).toBeTruthy();
  expect(mockPush).not.toHaveBeenCalled();
});

it("hides the card once the order is paid elsewhere while Home is open", async () => {
  jest.mocked(api.getOrder).mockResolvedValue(acceptedOrder([QR_OPTION]));
  await killedBehindPicker();
  await renderScreen(<ResumeSlot />);
  expect(await screen.findByTestId("picker-resume-card")).toBeTruthy();

  jest.mocked(api.getOrder).mockResolvedValue(paidOrder());
  await act(async () => {
    invalidate("orders");
    await new Promise((resolve) => setTimeout(resolve, 200));
  });
  await waitFor(() => expect(screen.queryByTestId("picker-resume-card")).toBeNull());
  await waitFor(async () => expect(await AsyncStorage.getItem(RESUME_KEY)).toBeNull());
});

it("shows no card and forgets the payment once it was paid between the kill and the restart", async () => {
  jest.mocked(api.getOrder).mockResolvedValue(paidOrder());
  await killedBehindPicker();
  await renderScreen(<ResumeSlot />);
  await waitFor(() => expect(api.getOrder).toHaveBeenCalled());
  await waitFor(async () => expect(await AsyncStorage.getItem(RESUME_KEY)).toBeNull());
  expect(screen.queryByTestId("picker-resume-card")).toBeNull();
  expect(usePickerResume.getState().offer).toBeNull();
});

it("shows no card once the pay window ran out", async () => {
  const order = acceptedOrder([QR_OPTION]);
  jest.mocked(api.getOrder).mockResolvedValue({ ...order, expressOrder: { ...order.expressOrder!, payBy: new Date(Date.now() - 1000).toISOString() } });
  await killedBehindPicker();
  await renderScreen(<ResumeSlot />);
  await waitFor(async () => expect(await AsyncStorage.getItem(RESUME_KEY)).toBeNull());
  expect(screen.queryByTestId("picker-resume-card")).toBeNull();
});

it("never shows another account's payment", async () => {
  await killedBehindPicker("order_1", "u1", "u2");
  await renderScreen(<ResumeSlot />);
  await waitFor(async () => expect(await AsyncStorage.getItem(RESUME_KEY)).toBeNull());
  expect(screen.queryByTestId("picker-resume-card")).toBeNull();
  expect(api.getOrder).not.toHaveBeenCalled();
});
