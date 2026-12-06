import AsyncStorage from "@react-native-async-storage/async-storage";
import { fireEvent, screen, waitFor } from "@testing-library/react-native";

import * as api from "@/lib/api";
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

// gridgo-client#548: one tap opens the receipt panel itself, exactly once. One press per file.

it("opens the order's QR receipt once, after the step is removed from disk", async () => {
  resetServerClock(0, true);
  jest.mocked(api.getOrder).mockResolvedValue(acceptedOrder([QR_OPTION]));
  await killedBehindPicker();
  await renderScreen(<ResumeSlot />);

  fireEvent.press(await screen.findByRole("button", { name: /^Finish paying for your Express order/ }));

  await waitFor(() => expect(mockPush).toHaveBeenCalledTimes(1));
  expect(mockPush).toHaveBeenCalledWith({ pathname: "/express/order/[id]", params: { id: "order_1", receipt: "1" } });
  expect(await AsyncStorage.getItem(RESUME_KEY)).toBeNull();
  expect(usePickerResume.getState().offer).toBeNull();
  // A second launch offers nothing.
  await usePickerResume.getState().load();
  expect(usePickerResume.getState().offer).toBeNull();
});
