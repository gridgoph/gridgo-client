import { render, screen, within } from "@testing-library/react-native";
import { Dimensions, StyleSheet } from "react-native";

import { MoneyBox, StepList } from "@/components/express/AcceptFirstParts";
import { moneyBoxRowsMaxHeight, type MoneyRow } from "@/lib/acceptFirst";

// 7AF18935 second review, red 1: 20 agreed extras pushed Pay GRIDGO, the receipt
// and Send receipt below a 390x844 screen that never scrolls.

const TWENTY_EXTRAS: MoneyRow[] = [
  { label: "Printing · 12 pages × ₱3 · shop price", value: "₱36" },
  { label: "GRIDGO service fee", value: "₱13", explainer: "What GRIDGO charges for running the order." },
  ...Array.from({ length: 20 }, (_, i) => ({ label: `Extra ${i + 1} · 1 ×`, value: "₱0.50" })),
  { label: "Delivery · rider", value: "₱89" },
  { label: "Total", value: "₱158.50", strong: true },
];

it("caps the rows at a fifth of the window, never under four rows", () => {
  expect(moneyBoxRowsMaxHeight(844)).toBe(169);
  expect(moneyBoxRowsMaxHeight(480)).toBe(112);
});

it("scrolls a long breakdown inside its box and keeps the total outside the scroll", async () => {
  await render(<MoneyBox rows={TWENTY_EXTRAS} />);
  const rows = screen.getByTestId("money-box-rows");
  expect(StyleSheet.flatten(rows.props.style).maxHeight).toBe(moneyBoxRowsMaxHeight(Dimensions.get("window").height));
  expect(within(rows).getByText("Extra 20 · 1 ×")).toBeTruthy();
  expect(within(rows).queryByText("Total")).toBeNull();
  expect(screen.getByText("Total")).toBeTruthy();
  expect(screen.getByText("₱158.50")).toBeTruthy();
});

// dev-client-layout-20261218: at text 2.0 the fee read "₱7.5" with its last zero alone below, and
// the steps under review ended in ellipses. Jest has no text layout: this pins the rules.
it("never lets the fee amount shrink, and lets its label wrap", async () => {
  await render(<MoneyBox rows={[{ label: "GRIDGO service fee", value: "₱7.50", explainer: "What GRIDGO charges." }, { label: "Total", value: "₱43.50", strong: true }]} />);
  const amount = screen.getByText("₱7.50");
  expect(String(amount.props.className)).not.toContain("shrink");
  expect(String(screen.getByTestId("service-fee-amount").props.className)).toContain("shrink-0");
  expect(screen.getByText("GRIDGO service fee").props.numberOfLines).toBeUndefined();
});

it("wraps a step label rather than cutting it", async () => {
  await render(<StepList steps={[{ label: "GRIDGO checks payment", state: "current" }, { label: "Shop prints", state: "next" }]} />);
  expect(screen.getByText("GRIDGO checks payment").props.numberOfLines).toBeUndefined();
  expect(screen.getByText("Shop prints").props.numberOfLines).toBeUndefined();
});
