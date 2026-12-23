import { fireEvent, render, screen } from "@testing-library/react-native";
import { VoucherCodeRow } from "@/components/VoucherCodeRow";
import { copyText } from "@/lib/copyText";

jest.mock("@/lib/copyText", () => ({ copyText: jest.fn() }));

it("allows large text to wrap between groups and copies the entire original code", async () => {
  jest.mocked(copyText).mockResolvedValue(true);
  await render(<VoucherCodeRow code="ABCD0123456789EF" />);
  const label = screen.getByText("ABCD 0123 4567 89EF");
  expect(label.props.numberOfLines).toBeUndefined();
  expect(label.props.adjustsFontSizeToFit).not.toBe(true);
  expect(label.props.selectable).toBe(true);
  await fireEvent.press(screen.getByRole("button", { name: "Copy the voucher code" }));
  expect(copyText).toHaveBeenCalledWith("ABCD0123456789EF");
  expect(await screen.findByRole("button", { name: "Code copied" })).toBeTruthy();
});
