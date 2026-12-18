import { fireEvent, screen } from "@testing-library/react-native";
import { StyleSheet } from "react-native";

import { SentStepLine } from "@/components/express/AcceptFirstParts";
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

// Review of #517: the current step read as disabled, its label was 12 px
// amber (about 2.2:1 in Light), and each tab was 24 px tall.
it("marks the current step selected, never disabled, in ink, on a 44 px target", async () => {
  await renderScreen(<ExpressStepBar step="preview" canGo={(entry) => entry === "files"} onStep={jest.fn()} />);
  const current = screen.getByLabelText("Preview");
  expect(current.props.accessibilityState).toEqual({ selected: true, disabled: false });
  expect(current.props.className ?? "").toContain("gg-touch");
  expect(screen.getByText("Preview").props.className).toContain("text-text-primary");
  expect(screen.getByText("Preview").props.className).not.toContain("text-brand");
  expect(screen.getByLabelText("Files").props.accessibilityState).toEqual({ selected: false, disabled: false });
  expect(screen.getByLabelText("Pay").props.accessibilityState).toEqual({ selected: false, disabled: true });
});

it("draws the sent step line's current label in ink too", async () => {
  await renderScreen(<SentStepLine current="printer" />);
  expect(screen.getByText("Printer").props.className).toContain("text-text-primary");
  expect(screen.getByText("Printer").props.className).not.toContain("text-brand");
});

// dev-androidfixes-extras-20261218, item 3: at text 2.0 the pickup PIN screen read "Previe…".
it("shrinks the sent step labels together rather than cut one short", async () => {
  await renderScreen(<SentStepLine current="done" />);
  const visible = screen.getByText("Preview");
  expect(StyleSheet.flatten(visible.props.style)?.fontSize).toBeUndefined();
  const layout = (node: Parameters<typeof fireEvent>[0], width: number) =>
    fireEvent(node, "layout", { nativeEvent: { layout: { x: 0, y: 0, width, height: 16 } } });
  // Each label's quarter of a 360pt line, then what each needs at text 2.0.
  await layout(screen.getByText("Files").parent!, 76);
  const widths: Record<string, number> = { Files: 52, Preview: 91, Printer: 85, Pay: 45 };
  for (const [label, width] of Object.entries(widths)) {
    const copies = screen.getAllByText(label, { includeHiddenElements: true });
    await layout(copies[copies.length - 1], width);
  }
  for (const label of Object.keys(widths)) {
    expect(StyleSheet.flatten(screen.getByText(label).props.style)?.fontSize).toBeCloseTo(12 * (74 / 91));
  }
});

// Review of #678: the step bar before sending has the same four labels, and cut "Preview" the same way.
it("shrinks the step bar's labels together before sending too", async () => {
  await renderScreen(<ExpressStepBar step="preview" canGo={() => true} onStep={() => undefined} />);
  const layout = (node: Parameters<typeof fireEvent>[0], width: number) =>
    fireEvent(node, "layout", { nativeEvent: { layout: { x: 0, y: 0, width, height: 16 } } });
  await layout(screen.getByRole("tab", { name: "Files" }), 76);
  const widths: Record<string, number> = { Files: 52, Preview: 91, Printer: 85, Pay: 45 };
  for (const [label, width] of Object.entries(widths)) {
    const copies = screen.getAllByText(label, { includeHiddenElements: true });
    await layout(copies[copies.length - 1], width);
  }
  for (const label of Object.keys(widths)) {
    expect(StyleSheet.flatten(screen.getByText(label).props.style)?.fontSize).toBeCloseTo(12 * (74 / 91));
  }
});

