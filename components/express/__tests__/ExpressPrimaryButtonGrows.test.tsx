import { screen } from "@testing-library/react-native";
import { StyleSheet } from "react-native";

import { PrimaryButton } from "@/components/express/AcceptFirstParts";
import { renderScreen } from "@/test/renderScreen";

// Review of #678: "Send new receipt" wraps at text 2.0 on a narrow phone and was cut
// inside the fixed 44pt button. It grows with its label; one line stays 44pt.
it("lets a wrapped Express label take its lines", async () => {
  await renderScreen(<PrimaryButton label="Send new receipt" onPress={() => undefined} />);
  const style = StyleSheet.flatten(screen.getByRole("button", { name: "Send new receipt" }).props.style);
  expect(style).toMatchObject({ height: "auto", minHeight: 44 });
  expect(String(screen.getByText("Send new receipt").props.className)).toContain("shrink");
});
