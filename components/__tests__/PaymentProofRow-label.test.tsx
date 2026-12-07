import { screen } from "@testing-library/react-native";

import { PaymentProofRow } from "@/components/PaymentProofRow";
import { renderScreen } from "@/test/renderScreen";

/*
  gg-e2e-dev-run-e polish row (shot 208): asked for the "Add screenshot"
  button by name, checkout found nothing, because the button was named "Add
  the screenshot". The name a button answers to must contain the words it
  shows (WCAG 2.5.3, Label in Name): a voice-control "tap Add screenshot"
  missed it the same way. No presses in this file.
*/

const base = { fileName: null, fileId: null, localUri: null, progress: 0, error: null };
const row = (state: Record<string, unknown>) => (
  <PaymentProofRow
    state={{ ...base, ...state } as never}
    reading={false}
    error={null}
    onPick={jest.fn()}
    onView={jest.fn()}
    onReset={jest.fn()}
    onRetry={jest.fn()}
  />
);

it("answers to the words it shows before a screenshot is added", async () => {
  await renderScreen(row({ phase: "empty" }));
  expect(screen.getByRole("button", { name: "Add screenshot" })).toBeTruthy();
  expect(screen.getByText("Add screenshot")).toBeTruthy();
});

it("answers to Choose another once a screenshot is in", async () => {
  await renderScreen(row({ phase: "stored", fileId: "file_1", localUri: "file:///receipt.png" }));
  expect(screen.getByText("Choose another")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Choose another screenshot" })).toBeTruthy();
});

it("answers to Choose another after a failed send too", async () => {
  await renderScreen(row({ phase: "failed", localUri: "file:///receipt.png", error: "Did not reach GRIDGO." }));
  expect(screen.getByText("Choose another")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Choose another screenshot" })).toBeTruthy();
});
