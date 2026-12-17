import { screen } from "@testing-library/react-native";
import { StyleSheet } from "react-native";

import { Controls } from "@/components/oneOrder/Controls";
import { renderScreen } from "@/test/renderScreen";
import { job } from "@/test/serviceOrder";

// dev-neworderflow-20261218, B1: Preview crashed on Android as soon as it drew
// the quantity, whose className centred it. Run by the phone's own style code.
jest.mock("react-native", () => jest.requireActual("@/test/nativeTextInput").nativeTextInput());

const { registerCSS } = jest.requireActual<{ registerCSS: (css: string) => void }>("react-native-css/jest");

it("draws Preview's quantity on a phone, centred", async () => {
  registerCSS(`.text-center { text-align: center; } .min-h-12 { min-height: 48px; }`);
  await renderScreen(<Controls job={job} change={jest.fn()} />);
  expect(StyleSheet.flatten(screen.getByLabelText("Quantity").props.style)).toMatchObject({ minHeight: 48, textAlign: "center" });
});
