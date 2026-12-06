import { render, screen } from "@testing-library/react-native";
import { Text } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { BottomPanel } from "@/components/express/AcceptFirstParts";

// prodqa 1206: Pay and Send sat over Android's three-button bar, and taps near the edge missed.
it("keeps its last button above the phone's navigation bar", async () => {
  await render(
    <SafeAreaProvider
      initialMetrics={{ frame: { x: 0, y: 0, width: 393, height: 873 }, insets: { top: 24, left: 0, right: 0, bottom: 48 } }}
    >
      <BottomPanel>
        <Text>Send sample receipt</Text>
      </BottomPanel>
    </SafeAreaProvider>,
  );
  expect(screen.getByTestId("express-bottom-panel")).toHaveStyle({ paddingBottom: 48 });
});
