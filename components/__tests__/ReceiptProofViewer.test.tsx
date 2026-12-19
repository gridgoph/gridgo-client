import { fireEvent, render, screen } from "@testing-library/react-native";
import { StyleSheet } from "react-native";

import { ReceiptProofViewer } from "@/components/ReceiptProofViewer";

jest.mock("react-native-safe-area-context", () => {
  const actual = jest.requireActual("react-native-safe-area-context/jest/mock").default;
  return { ...actual, useSafeAreaInsets: () => ({ top: 59, right: 0, bottom: 34, left: 0 }) };
});

describe("ReceiptProofViewer", () => {
  it("clears the status bar and the home indicator by the phone's own insets", async () => {
    await render(<ReceiptProofViewer visible uri="file:///receipt.jpg" label="Payment receipt" onClose={jest.fn()} />);

    const stage = StyleSheet.flatten(screen.getByTestId("receipt-proof-stage").props.style);
    // The old fixed 48 sat under a 59pt notch.
    expect(stage.paddingTop).toBe(59 + 16);
    expect(stage.paddingBottom).toBe(34 + 16);
    expect(screen.getByLabelText("Payment receipt")).toBeTruthy();
  });

  it("draws no picture without a receipt, and still closes", async () => {
    const onClose = jest.fn();
    await render(<ReceiptProofViewer visible uri={null} label="Payment receipt" onClose={onClose} />);

    expect(screen.queryByLabelText("Payment receipt")).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Close receipt" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
