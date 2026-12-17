import { fireEvent, render, screen } from "@testing-library/react-native";
import type { ComponentType } from "react";
import { StyleSheet, TextInput, type TextInputProps } from "react-native";

import { ExactColoursSection } from "@/components/ExactColoursSection";

// An aligned className crashed on Android with every test green, because Jest
// skips the library that draws a TextInput's classes on a phone. Here it runs.
jest.mock("react-native", () => jest.requireActual("@/test/nativeTextInput").nativeTextInput());

// Required rather than imported: its typed source is not this app's to check.
const { registerCSS } = jest.requireActual<{ registerCSS: (css: string) => void }>("react-native-css/jest");
const Input = TextInput as unknown as ComponentType<TextInputProps & { className?: string }>;

beforeEach(() => {
  registerCSS(`
    .text-center { text-align: center; }
    .gg-field { height: 48px; border-width: 1px; }
  `);
});

it("still crashes in the library when a className aligns an input: the reason for the rule", async () => {
  const quiet = jest.spyOn(console, "error").mockImplementation(() => undefined);
  await expect(
    (async () => {
      await render(<Input accessibilityLabel="Quantity" className="gg-field text-center" />);
    })(),
  ).rejects.toThrow(/is not a function/);
  quiet.mockRestore();
});

it("aligns from style, and keeps the other classes", async () => {
  await render(<Input accessibilityLabel="Quantity" className="gg-field" style={{ textAlign: "center" }} />);
  expect(StyleSheet.flatten(screen.getByLabelText("Quantity").props.style)).toMatchObject({ height: 48, textAlign: "center" });
});

it("draws the four CMYK boxes of the artwork step, centred", async () => {
  await render(
    <ExactColoursSection
      lineId="line_1"
      targets={[
        { label: "Red", format: "cmyk", value: "C0 M90 Y60 K30", cmyk: { c: 0, m: 90, y: 60, k: 30 }, hex: null, swatchHex: "#B3122C", swatchApproximate: true },
      ]}
      artworkColors={[]}
      fileName={() => "logo.pdf"}
    />,
  );
  fireEvent.press(screen.getByLabelText("Change Red"));
  for (const ink of ["Cyan", "Magenta", "Yellow", "Black"]) {
    expect(StyleSheet.flatten((await screen.findByLabelText(`${ink} percent`)).props.style)).toMatchObject({ height: 48, textAlign: "center" });
  }
});
