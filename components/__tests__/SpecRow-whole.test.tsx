import { render, screen } from "@testing-library/react-native";

import { PaymentUnderReviewCard } from "@/components/PaymentPanel";
import { SpecRow } from "@/components/SpecRow";
import type { Order } from "@/lib/api";

// dev-paymentwording-20261218, item 3: at text 2.0 the payment check card's
// "₱43.50" broke into four lines beside "Downpayment submitted".

const classes = (node: { props: { className?: string } } | null | undefined) => (node?.props.className ?? "").split(" ");

it("keeps a whole value in one piece: the row wraps, the value never shrinks", async () => {
  await render(<SpecRow label="Downpayment submitted" value="₱43.50" whole />);
  const value = screen.getByText("₱43.50");
  expect(classes(value)).not.toContain("shrink");
  expect(classes(value.parent)).toContain("flex-wrap");
  expect(classes(screen.getByText("Downpayment submitted"))).toContain("shrink");
});

it("leaves every other row as it was: a long value wraps beside its label", async () => {
  await render(<SpecRow label="Address" value="Unit 4, 12 Rizal Street, Poblacion District, Davao City" />);
  const value = screen.getByText(/Rizal Street/);
  expect(classes(value)).toContain("shrink");
  expect(classes(value.parent)).not.toContain("flex-wrap");
  expect(classes(screen.getByText("Address"))).toContain("shrink-0");
});

it("shows the amount sent on the payment check card whole", async () => {
  const order = {
    id: "order_1",
    state: "downpayment_review",
    downpaymentPercent: 50,
    payments: { initial: { amountMinor: 4350, method: "qr_manual", status: "pending_confirmation", reference: "1234567890" } },
  } as unknown as Order;
  await render(<PaymentUnderReviewCard order={order} installment="downpayment" />);
  expect(classes(screen.getByText("₱43.50").parent)).toContain("flex-wrap");
});
