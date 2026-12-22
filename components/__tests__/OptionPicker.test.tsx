import { fireEvent, screen } from "@testing-library/react-native";

import { OptionPicker } from "@/components/form/OptionPicker";
import { renderInSafeArea } from "@/test/checkoutVoucherHarness";

const options = [
  { value: "material_quality", label: "Print or material quality" },
  { value: "wrong_item", label: "Wrong item or quantity" },
];
const field = {
  title: "What is wrong?",
  placeholder: "Choose what went wrong",
  accessibilityLabel: "Type of issue",
  options,
};

it("exposes the full value and keeps the server key when a different option is chosen", async () => {
  const change = jest.fn();
  await renderInSafeArea(<OptionPicker {...field} value="material_quality" onChange={change} />);
  const button = screen.getByRole("button", { name: field.accessibilityLabel });
  expect(button.props.accessibilityValue).toEqual({ text: options[0].label });
  expect(screen.getByText(options[0].label).props.numberOfLines).toBeUndefined();
  await fireEvent.press(button);
  await fireEvent.press(await screen.findByText(options[1].label));
  expect(change).toHaveBeenCalledWith("wrong_item");
});

it("announces a discontinued selection and respects a locked field", async () => {
  const change = jest.fn();
  await renderInSafeArea(<OptionPicker {...field} disabled value="discontinued" onChange={change} />);
  const button = screen.getByRole("button", { name: field.accessibilityLabel });
  expect(button).toBeDisabled();
  expect(button.props.accessibilityValue).toEqual({ text: "discontinued — no longer offered" });
  expect(change).not.toHaveBeenCalled();
});
