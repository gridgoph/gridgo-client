import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { DeviceEventEmitter } from "react-native";
import { State } from "react-native-gesture-handler";
import { getByGestureTestId } from "react-native-gesture-handler/jest-utils";

import { SignaturePad } from "@/components/SignaturePad";
import type { Signature } from "@/lib/signature";

/** `TouchEventType.TOUCHES_UP`, which the library does not export. */
const TOUCHES_UP = 3;

/** The raw events iPhone and web send: a touch that never moves never activates the pan. */
async function touchWithoutMoving(end: "lift" | "taken") {
  const onChange = jest.fn<void, [Signature]>();
  await render(<SignaturePad value={null} onChange={onChange} height={180} />);
  await act(async () => {
    fireEvent(screen.getByLabelText("Signature pad, empty"), "layout", {
      nativeEvent: { layout: { x: 0, y: 0, width: 300, height: 180 } },
    });
  });
  const { handlerTag } = getByGestureTestId("signature-pad") as unknown as { handlerTag: number };
  const at = { handlerTag, x: 80, y: 60 };
  const touch = { handlerTag, state: State.BEGAN, numberOfTouches: 0, allTouches: [], changedTouches: [] };
  await act(async () => {
    DeviceEventEmitter.emit("onGestureHandlerStateChange", { ...at, oldState: State.UNDETERMINED, state: State.BEGAN });
    if (end === "lift") {
      DeviceEventEmitter.emit("onGestureHandlerEvent", { ...touch, eventType: TOUCHES_UP });
    }
    DeviceEventEmitter.emit("onGestureHandlerStateChange", { ...at, oldState: State.BEGAN, state: State.FAILED });
  });
  return onChange;
}

it("keeps the dot from a tap that did not move", async () => {
  const onChange = await touchWithoutMoving("lift");
  expect(onChange).toHaveBeenCalledTimes(1);
  expect(onChange.mock.calls[0][0].strokes).toEqual([[{ x: 80, y: 60 }]]);
});

it("drops a touch the system took away", async () => {
  const onChange = await touchWithoutMoving("taken");
  expect(onChange).not.toHaveBeenCalled();
});
