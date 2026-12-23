import { act, fireEvent, screen } from "@testing-library/react-native";
import { State } from "react-native-gesture-handler";
import { fireGestureHandler, getByGestureTestId } from "react-native-gesture-handler/jest-utils";

import { PrioritySorter } from "@/components/PrioritySorter";
import { renderScreen } from "@/test/renderScreen";

const order = ["quality", "speed", "cost", "distance"] as const;

it("moves a wrapped last row to the top by its native handle and releases the scroll lock", async () => {
  const onChange = jest.fn();
  const onDragging = jest.fn();
  await renderScreen(<PrioritySorter order={order} disabled={false} onChange={onChange} onDragging={onDragging} />);
  let y = 0;
  for (const key of order) {
    const height = key === "distance" ? 96 : 64;
    await fireEvent(screen.getByTestId(`priority-${key}`), "layout", {
      nativeEvent: { layout: { x: 0, y, width: 320, height } },
    });
    y += height + 8;
  }

  await act(async () => {
    fireGestureHandler(getByGestureTestId("drag-distance"), [
      { state: State.BEGAN, translationY: 0 },
      { state: State.ACTIVE, translationY: -8 },
      { state: State.ACTIVE, translationY: -160 },
      { state: State.END, translationY: -216 },
    ]);
  });
  expect(onDragging).toHaveBeenCalledWith(true);
  expect(onDragging).toHaveBeenLastCalledWith(false);
  expect(onChange).toHaveBeenCalledTimes(1);
  expect(onChange).toHaveBeenCalledWith(["distance", "quality", "speed", "cost"]);
});

it("releases a cancelled drag without opening the position picker or changing the order", async () => {
  const onChange = jest.fn();
  const onDragging = jest.fn();
  await renderScreen(<PrioritySorter order={order} disabled={false} onChange={onChange} onDragging={onDragging} />);
  await act(async () => {
    fireGestureHandler(getByGestureTestId("drag-quality"), [
      { state: State.BEGAN, translationY: 0 },
      { state: State.ACTIVE, translationY: 0 },
      { state: State.CANCELLED, translationY: 0 },
    ]);
  });
  expect(onDragging).toHaveBeenLastCalledWith(false);
  expect(onChange).not.toHaveBeenCalled();
  expect(screen.queryByLabelText("Move Quality to position 1")).toBeNull();
});
