import { fireEvent, screen } from "@testing-library/react-native";

import HomeScreen from "@/app/(tabs)/home";
import { renderScreen } from "@/test/renderScreen";
import { resetExpressHome } from "@/test/expressHomeHarness";
import { setFlows } from "@/test/flowSwitches";

const mockPush = jest.fn();

jest.mock("expo-router", () => jest.requireActual("@/test/expressHomeHarness").expressHomeRouter((href: unknown) => mockPush(href)));
jest.mock("@/lib/api", () => jest.requireActual("@/test/expressHomeHarness").expressHomeApiMock());

beforeEach(() => {
  mockPush.mockClear();
  // No popup in the way: today's is already shown.
  resetExpressHome({ showPopup: false });
});

// client#441: the yellow Express tile took Reorder's place. It asks "How soon
// do you need it?" before any file is chosen (captain, 7 December 2026).
it("asks how soon from the yellow tile, and Reorder is gone", async () => {
  await renderScreen(<HomeScreen />);

  expect(screen.queryByTestId("reorder-tile")).toBeNull();
  expect(await screen.findByText("Print your docs now")).toBeTruthy();
  expect(screen.getByText("Skip the line →")).toBeTruthy();
  fireEvent.press(screen.getByLabelText("Express. Print your docs now"));
  expect(mockPush).toHaveBeenCalledWith({ pathname: "/request/how-soon", params: {} });
});

it("opens Documents in the one order flow, never the old question", async () => {
  setFlows({ one: true });
  await renderScreen(<HomeScreen />);

  await fireEvent.press(await screen.findByLabelText("Express. Print your docs now"));
  expect(mockPush).toHaveBeenCalledTimes(1);
  expect(mockPush).toHaveBeenCalledWith({ pathname: "/services", params: { category: "document_publication", product: "ap_document_printing" } });
});
