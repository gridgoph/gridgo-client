import AsyncStorage from "@react-native-async-storage/async-storage";
import { screen, waitFor } from "@testing-library/react-native";

import * as api from "@/lib/api";
import { resetServerClock } from "@/lib/serverClock";
import { usePickerResume } from "@/store/pickerResume";
import { acceptedOrder, QR_OPTION } from "@/test/acceptFirstFixtures";
import { killedBehindPicker, RESUME_KEY, ResumeSlot } from "@/test/pickerResumeHarness";
import { renderScreen } from "@/test/renderScreen";

const mockPush = jest.fn();
jest.mock("expo-router", () => ({ useRouter: () => ({ push: mockPush, replace: jest.fn() }) }));
jest.mock("@/lib/api", () => ({ ...jest.requireActual("@/lib/api"), getOrder: jest.fn() }));

// gridgo-client#548. No presses in this file: the tap is in PickerResumeCard-open.test.tsx.

const CASH = { method: "cash_at_pickup" as const, available: true, reason: null };

beforeEach(() => {
  resetServerClock(0, true);
  mockPush.mockReset();
  jest.mocked(api.getOrder).mockReset();
});

it("offers the receipt on Home with GRIDGO's time left, and goes nowhere by itself", async () => {
  jest.mocked(api.getOrder).mockResolvedValue(acceptedOrder([CASH, QR_OPTION]));
  await killedBehindPicker({ kind: "express_receipt", orderId: "order_1" });
  await renderScreen(<ResumeSlot />);

  expect(await screen.findByText("Finish paying for your Express order")).toBeTruthy();
  expect(screen.getByText(/^Pay within 4:\d\d\. The screenshot you chose did not come through\. Add it again\.$/)).toBeTruthy();
  expect(api.getOrder).toHaveBeenCalledTimes(1);
  expect(mockPush).not.toHaveBeenCalled();
});

it("shows no card and forgets the step once the order was paid between the kill and the restart", async () => {
  const order = acceptedOrder([QR_OPTION]);
  jest.mocked(api.getOrder).mockResolvedValue({
    ...order,
    state: "initial_payment_review",
    expressOrder: { ...order.expressOrder!, payment: { ...order.expressOrder!.payment!, status: "submitted" } },
  } as api.Order);
  await killedBehindPicker({ kind: "express_receipt", orderId: "order_1" });
  await renderScreen(<ResumeSlot />);

  await waitFor(() => expect(api.getOrder).toHaveBeenCalled());
  await waitFor(async () => expect(await AsyncStorage.getItem(RESUME_KEY)).toBeNull());
  expect(screen.queryByTestId("picker-resume-card")).toBeNull();
  expect(usePickerResume.getState().offer).toBeNull();
});

it("shows no card once the pay window ran out", async () => {
  const order = acceptedOrder([QR_OPTION]);
  jest.mocked(api.getOrder).mockResolvedValue({ ...order, expressOrder: { ...order.expressOrder!, payBy: new Date(Date.now() - 1000).toISOString() } });
  await killedBehindPicker({ kind: "express_receipt", orderId: "order_1" });
  await renderScreen(<ResumeSlot />);
  await waitFor(async () => expect(await AsyncStorage.getItem(RESUME_KEY)).toBeNull());
  expect(screen.queryByTestId("picker-resume-card")).toBeNull();
});

it("never shows another account's step", async () => {
  await killedBehindPicker({ kind: "express_files", fileIds: ["f1"], planPreset: null }, "u1", "u2");
  await renderScreen(<ResumeSlot />);
  await waitFor(async () => expect(await AsyncStorage.getItem(RESUME_KEY)).toBeNull());
  expect(screen.queryByTestId("picker-resume-card")).toBeNull();
});

it("offers the Files step", async () => {
  await killedBehindPicker({ kind: "express_files", fileIds: ["f1"], planPreset: null });
  await renderScreen(<ResumeSlot />);
  expect(await screen.findByText("Continue your Express files")).toBeTruthy();
  expect(screen.getByText("The file you were choosing did not come through. Your other files are kept. Add it again.")).toBeTruthy();
  expect(mockPush).not.toHaveBeenCalled();
});
