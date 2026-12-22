import { fireEvent, screen } from "@testing-library/react-native";
import { Text, TextInput } from "react-native";

import { FormScreen, KEYBOARD_CARET_GAP } from "@/components/FormScreen";
import { renderScreen } from "@/test/renderScreen";

const action = <Text>Save</Text>;

it("keeps an edited field clear of a measured action bar without doubling the bottom inset", async () => {
  const view = await renderScreen(<FormScreen footer={action}><TextInput /></FormScreen>);
  const scrollOffset = () => screen.getByTestId("form-scroll").props.bottomOffset;
  const bar = () => screen.getByTestId("form-actions");
  expect(scrollOffset()).toBe(KEYBOARD_CARET_GAP);
  await fireEvent(bar(), "layout", { nativeEvent: { layout: { height: 68.5 } } });
  expect(bar().props.enabled).toBe(true);
  expect(bar().props.offset).toEqual({ opened: 34 });
  expect(scrollOffset()).toBe(KEYBOARD_CARET_GAP + 69);
  await view.rerender(<FormScreen><TextInput /></FormScreen>);
  expect(screen.queryByTestId("form-actions")).toBeNull();
  expect(scrollOffset()).toBe(KEYBOARD_CARET_GAP);
});

it("leaves room to type when a tall summary cannot fit above the keyboard", async () => {
  await renderScreen(<FormScreen edges={[]} bottomOffset={56} footer={action}><TextInput /></FormScreen>);
  const bar = () => screen.getByTestId("form-actions");
  await fireEvent(bar(), "layout", { nativeEvent: { layout: { height: 500 } } });
  expect(bar().props.enabled).toBe(false);
  expect(bar().props.offset).toEqual({ opened: 0 });
  expect(screen.getByTestId("form-scroll").props.bottomOffset).toBe(56);
});
