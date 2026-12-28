import { act, render, screen } from "@testing-library/react-native";
import { makeMutable } from "react-native-reanimated";

import { PrintJourney } from "@/components/onboarding/PrintJourney";

const RIDE = 3, DOOR = 4;
const position = makeMutable(RIDE);
const origin = makeMutable({ x: 0, y: 0, dot: 0 });
const scene = (active: number, height = 420) => (
  <PrintJourney position={position} origin={origin} width={390} height={height} resultHeight={height} active={active} kind="shirt" />
);

// Both wheels share one style, and Reanimated's Jest harness follows only the last of them.
const wheel = () => {
  const { value } = screen.getAllByTestId("journey-wheel", { includeHiddenElements: true }).at(-1)!.props.jestAnimatedStyle;
  return parseFloat((value.transform as { rotate: string }[])[0].rotate);
};

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

it("keeps the wheels rolling forward when a page turn catches the loop part way", async () => {
  const view = await render(scene(DOOR));
  await act(async () => { jest.advanceTimersByTime(1700); });
  await view.rerender(scene(RIDE));
  let before = wheel();
  let furthest = 0;
  // Three rounds of 4.2 seconds, seen every 50 ms.
  for (let ms = 0; ms < 12_600; ms += 50) {
    await act(async () => { jest.advanceTimersByTime(50); });
    const now = wheel();
    // A whole turn looks the same, so only the part of one that shows counts.
    const step = (((now - before) % 360) + 360) % 360;
    furthest = Math.max(furthest, step);
    before = now;
  }
  expect(furthest).toBeGreaterThan(5);
  expect(furthest).toBeLessThan(40);
});

it("drops the floating tags when large text leaves the scene too small for them", async () => {
  const view = await render(scene(RIDE));
  expect(screen.getByText("On the way", { includeHiddenElements: true })).toBeTruthy();
  await view.rerender(scene(RIDE, 170));
  expect(screen.queryByText("On the way", { includeHiddenElements: true })).toBeNull();
});
