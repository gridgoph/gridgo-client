import { act, render } from "@testing-library/react-native";
import { Profiler } from "react";
import { Text } from "react-native";

import { usePickerResumeCard } from "@/components/PickerResumeCard";

jest.mock("expo-router", () => ({ useRouter: () => ({ push: jest.fn(), replace: jest.fn() }) }));
jest.mock("@/hooks/useLiveRefresh", () => ({ useLiveRefresh: () => undefined }));

function Host() {
  const card = usePickerResumeCard();
  return <Text>{card ? card.title : "none"}</Text>;
}

// Home calls this hook itself: with no payment to resume, it must not re-render Home every second.
it("does not tick while there is no payment to resume", async () => {
  jest.useFakeTimers();
  try {
    const commits = jest.fn();
    await render(
      <Profiler id="home" onRender={commits}>
        <Host />
      </Profiler>,
    );
    const settled = commits.mock.calls.length;
    await act(async () => {
      jest.advanceTimersByTime(10_000);
    });
    expect(commits.mock.calls.length - settled).toBe(0);
  } finally {
    jest.useRealTimers();
  }
});
