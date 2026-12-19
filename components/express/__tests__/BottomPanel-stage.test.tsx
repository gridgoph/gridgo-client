import { ScrollView, Text } from "react-native";

import { BottomPanel } from "@/components/express/AcceptFirstParts";
import { renderScreen } from "@/test/renderScreen";

// dev-client-layout-20261218: after Send the review kept the form's scroll offset, its heading
// scrolled away above the panel. A new stage opens at the panel's top.
it("opens a new stage at the top, and leaves the same stage where it is", async () => {
  const scrollTo = jest.spyOn(ScrollView.prototype, "scrollTo").mockImplementation(() => undefined);
  const panel = (stage: string) => (
    <BottomPanel stage={stage}>
      <Text>{stage}</Text>
    </BottomPanel>
  );
  const view = await renderScreen(panel("pay"));
  expect(scrollTo).not.toHaveBeenCalled();
  await view.rerender(panel("pay"));
  expect(scrollTo).not.toHaveBeenCalled();
  await view.rerender(panel("checking_payment"));
  expect(scrollTo).toHaveBeenCalledWith({ y: 0, animated: false });
  scrollTo.mockRestore();
});
