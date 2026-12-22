import { act, waitFor } from "@testing-library/react-native";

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

it("returns to the item's Artwork step with its file, once the basket is read", async () => {
  useCart.setState({ cart: null });
  usePickerResume.setState({
    owner: "u1",
    recovered: { kind: "artwork", lineId: "cline_1", attemptId: "pick_1", userId: "u1", at: Date.now(), assets: [] },
  });
  await renderScreen(<ResumeSlot />);
  expect(mockPush).not.toHaveBeenCalled();

  await act(async () => useCart.setState({ cart: { id: "cart_1", lines: [] } as never }));
  await waitFor(() => expect(mockPush).toHaveBeenCalledWith({ pathname: "/request/artwork", params: { lineId: "cline_1" } }));
  expect(mockPush).toHaveBeenCalledTimes(1);
  expect(usePickerResume.getState().artwork).toMatchObject({ lineId: "cline_1" });
});
