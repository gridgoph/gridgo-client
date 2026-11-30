import { fireEvent, screen } from "@testing-library/react-native";

import DocsScreen from "@/app/(tabs)/docs";
import { renderScreen } from "@/test/renderScreen";

const mockPush = jest.fn();

jest.mock("expo-router", () => jest.requireActual("@/test/docsScreenHarness").docsRouter((href: unknown) => mockPush(href)));
jest.mock("@/lib/api", () => jest.requireActual("@/test/docsScreenHarness").docsApiMock());
jest.mock("@/lib/shopBoards", () => jest.requireActual("@/test/docsScreenHarness").docsBoardsMock());

// A product below Express is an ordinary order: it starts at the date step.
it("starts an ordinary order for a product below Express", async () => {
  await renderScreen(<DocsScreen />);

  fireEvent.press(await screen.findByTestId("docs-row-binding_hardbound"));
  expect(mockPush).toHaveBeenCalledWith({
    pathname: "/request/when",
    params: { subcategory: "binding_hardbound", category: "document_publication" },
  });
});
