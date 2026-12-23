import { fireEvent, render, screen } from "@testing-library/react-native";

import { ServiceFeeRow } from "@/components/ServiceFeeRow";
import { SERVICE_FEE_EXPLAINER } from "@/lib/serviceFee";

describe("ServiceFeeRow", () => {
  it("shows the live rate, announces the amount in its label, and reveals the explainer on tap", async () => {
    await render(<ServiceFeeRow amountMinor={400} rateBps={1000} />);

    expect(screen.getByText("Service fee · 10%")).toBeTruthy();
    expect(screen.getByText("₱4.00")).toBeTruthy();
    expect(screen.queryByText(SERVICE_FEE_EXPLAINER)).toBeNull();

    await fireEvent.press(screen.getByLabelText("Service fee · 10%, ₱4.00"));
    expect(screen.getByText(SERVICE_FEE_EXPLAINER)).toBeTruthy();
  });

  it("includes both was and now amounts in the accessible label when a fee changed", async () => {
    await render(
      <ServiceFeeRow
        label="GRIDGO service fee"
        valueText="₱11.00"
        wasText="₱7.50"
        rateBps={null}
        compact
        showInfoIcon
      />,
    );

    expect(screen.getByLabelText("GRIDGO service fee, was ₱7.50, now ₱11.00")).toBeTruthy();
  });

  it("explains the fee without showing a peso amount when printing already includes it", async () => {
    await render(<ServiceFeeRow explainOnly rateBps={1000} />);

    expect(screen.getByText("Service fee · 10%")).toBeTruthy();
    expect(screen.getByText("Included")).toBeTruthy();
    expect(screen.queryByText("₱4.00")).toBeNull();
    expect(screen.queryByText("—")).toBeNull();

    await fireEvent.press(screen.getByLabelText("Service fee · 10%, Included"));
    expect(screen.getByText(SERVICE_FEE_EXPLAINER)).toBeTruthy();
    await fireEvent.press(screen.getByLabelText("Service fee · 10%, Included"));
    expect(screen.queryByText(SERVICE_FEE_EXPLAINER)).toBeNull();
  });
});
