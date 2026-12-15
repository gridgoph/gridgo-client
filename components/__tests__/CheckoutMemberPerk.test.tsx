import { fireEvent, render, screen } from "@testing-library/react-native";

import { CheckoutMemberPerk } from "@/components/CheckoutMemberPerk";
import { voucherCart } from "@/test/checkoutVoucherHarness";
import { monthly } from "@/test/monthlyMembership";

const top = { ...monthly, membershipId: "one", label: "Test Guild member", amountMinor: 350, useNumber: 2 };
const second = { ...top, membershipId: "two", label: "Book Club member", amountMinor: 200 };
const quote = { ...voucherCart().clientQuote!, memberPerk: top, memberPerkChoices: [top, second] };

it("does not offer Change without the server's choices", async () => {
  await render(<CheckoutMemberPerk quote={{ ...quote, memberPerkChoices: undefined }} busy={false} onChoose={jest.fn()} />);
  expect(screen.queryByText("Change")).toBeNull();
});

it("offers the quoted choices and lets the client return to automatic selection", async () => {
  const choose = jest.fn();
  await render(<CheckoutMemberPerk quote={{ ...quote, memberPerk: null }} busy={false} onChoose={choose} />);
  await fireEvent.press(screen.getByLabelText("Change member perk"));
  expect(await screen.findByText(/removes your voucher/)).toBeTruthy();
  expect(screen.getByText("−₱3.50")).toBeTruthy();
  await fireEvent.press(screen.getByText("Choose automatically"));
  expect(choose).toHaveBeenCalledWith(null);
});

it("selects by membership even when two discounts have the same value", async () => {
  const choose = jest.fn();
  const tied = { ...quote, memberPerkChoices: [top, { ...second, amountMinor: top.amountMinor }] };
  await render(<CheckoutMemberPerk quote={tied} busy={false} onChoose={choose} />);
  expect(screen.getByText(/Test Guild member · 10% off/)).toBeTruthy();
  expect(screen.getByText(/3 of 4 left this month/)).toBeTruthy();
  await fireEvent.press(screen.getByLabelText("Change member perk"));
  await fireEvent.press(await screen.findByText("Book Club member"));
  expect(choose).toHaveBeenCalledWith("two");
});
