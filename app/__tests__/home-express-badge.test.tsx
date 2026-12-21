import { fireEvent, screen } from "@testing-library/react-native";

import HomeScreen from "@/app/(tabs)/home";
import { renderScreen } from "@/test/renderScreen";
import { resetExpressHome } from "@/test/expressHomeHarness";

const mockPush = jest.fn();

jest.mock("expo-router", () => jest.requireActual("@/test/expressHomeHarness").expressHomeRouter((href: unknown) => mockPush(href)));
jest.mock("@/lib/api", () => jest.requireActual("@/test/expressHomeHarness").expressHomeApiMock());

beforeEach(() => {
  mockPush.mockClear();
  resetExpressHome({ showPopup: false });
});

// 32D616D3: the ⚡ still sits on Docs only, but Docs (bolt included) opens the
// Docs page; the yellow tile is the one way straight into Express.
it("opens the Docs page from the Docs shortcut, and the bolt is not its own button", async () => {
  await renderScreen(<HomeScreen />);

  const badges = await screen.findAllByTestId("express-badge", { includeHiddenElements: true });
  expect(badges).toHaveLength(1);
  expect(screen.queryByLabelText("Express documents")).toBeNull();
  await fireEvent.press(screen.getByLabelText("Document & publication printing, with Express"));
  expect(mockPush).toHaveBeenCalledWith("/docs");
});
