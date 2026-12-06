import { act, render } from "@testing-library/react-native";
import { Text } from "react-native";

import { usePickerResumeCard } from "@/components/PickerResumeCard";

jest.mock("expo-router", () => ({ useRouter: () => ({ push: jest.fn(), replace: jest.fn() }) }));
jest.mock("@/hooks/useLiveRefresh", () => ({ useLiveRefresh: () => undefined }));

let renders = 0;
function Host() {
  renders += 1;
  const card = usePickerResumeCard();
  return <Text>{card ? card.title : "none"}</Text>;
}

// Home calls this hook itself: with no payment to resume, it must not re-render Home every second.
it("does not tick while there is no payment to resume", async () => {
  jest.useFakeTimers();
  try {
    await render(<Host />);
    const settled = renders;
    await act(async () => {
      jest.advanceTimersByTime(10_000);
    });
    expect(renders - settled).toBe(0);
  } finally {
    jest.useRealTimers();
  }
});
