import { screen } from "@testing-library/react-native";
import { StyleSheet } from "react-native";

import { ExpressStepBar } from "@/components/express/ExpressChrome";
import { renderScreen } from "@/test/renderScreen";
import type { ExpressStep } from "@/store/express";

jest.mock("expo-router", () => ({ useRouter: () => ({ push: jest.fn(), back: jest.fn() }) }));

const ALL: ExpressStep[] = ["files", "preview", "printer", "pay"];
const LABEL: Record<ExpressStep, string> = { files: "Files", preview: "Preview", printer: "Printer", pay: "Pay" };

function ruleStyle(step: ExpressStep) {
  return StyleSheet.flatten(screen.getByTestId(`express-step-rule-${step}`).props.style) ?? {};
}

// UX review C-04: Files, Preview, Printer and Pay drew three stepper styles.
// Every step now draws the same four thin rules, as the reports' screens do.
it.each(ALL)("draws the same four rules on %s", async (step) => {
  await renderScreen(<ExpressStepBar step={step} canGo={() => true} onStep={jest.fn()} />);
  const heights = ALL.map((entry) => ruleStyle(entry).height);
  expect(new Set(heights).size).toBe(1);
  expect(screen.getByLabelText(LABEL[step]).props.accessibilityState).toMatchObject({ selected: true });
});
