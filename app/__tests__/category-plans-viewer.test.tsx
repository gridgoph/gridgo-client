import { fireEvent, render, screen } from "@testing-library/react-native";
import type { ReactElement } from "react";
import { SafeAreaProvider } from "react-native-safe-area-context";

import CategoryScreen from "@/app/request/[category]";
import { clearProductCategoryCache } from "@/lib/api";
import { clearBoardCache } from "@/lib/shopBoards";
import { usePlatformSettings } from "@/store/platformSettings";
import { PLANS_BOARD, PLANS_SHOP, PLANS_TREE } from "@/test/plansCategoryFixtures";

const mockPush = jest.fn();

jest.mock("expo-router", () => ({
  useRouter: () => ({ push: mockPush, replace: jest.fn(), back: jest.fn(), dismissTo: jest.fn() }),
  useLocalSearchParams: () => ({ category: "specialized_prototyping" }),
  useFocusEffect: (effect: () => void) => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { useEffect } = require("react");
    useEffect(effect, [effect]);
  },
}));

jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  getProductCategories: jest.fn(),
  productCategoriesNow: jest.fn(),
  catalogBoardPage: jest.fn(),
  getCatalogShop: jest.fn(),
}));

// eslint-disable-next-line @typescript-eslint/no-require-imports
const api = require("@/lib/api");

function renderInSafeArea(ui: ReactElement) {
  return render(ui, {
    wrapper: ({ children }) => (
      <SafeAreaProvider
        initialMetrics={{
          frame: { x: 0, y: 0, width: 390, height: 844 },
          insets: { top: 47, left: 0, right: 0, bottom: 34 },
        }}
      >
        {children}
      </SafeAreaProvider>
    ),
  });
}

beforeEach(() => {
  api.getProductCategories.mockResolvedValue(PLANS_TREE);
  api.productCategoriesNow.mockReturnValue(PLANS_TREE);
  clearProductCategoryCache();
  api.catalogBoardPage.mockResolvedValue({ shops: [PLANS_SHOP] });
  api.getCatalogShop.mockResolvedValue(PLANS_BOARD);
  clearBoardCache();
  usePlatformSettings.getState().reset();
  usePlatformSettings.getState().adopt({
    issueWindowHours: 24,
    serviceFeeRateBps: 1000,
    deliveryFeeBands: [{ maxDistanceMeters: null, feeMinor: 2500 }],
  });
});

// Two presses: this file holds one test (see AGENTS.md, "one press per test").
it("enlarges a plan sample from its arrow and prints it from the viewer (35BF569B R-3)", async () => {
  await renderInSafeArea(<CategoryScreen />);

  await fireEvent.press(await screen.findByLabelText("Enlarge the Digital Blueprint (White paper) sample"));
  expect(await screen.findByTestId("plan-sample-viewer")).toBeTruthy();
  expect(screen.getByText("Pinch to zoom · Blue ink on white paper")).toBeTruthy();
  expect(screen.getByTestId("plan-sample-image").props.source).toEqual({ uri: "https://media.gridgo.test/blue_print.jpg" });
  expect(mockPush).not.toHaveBeenCalled();

  await fireEvent.press(screen.getByTestId("plan-sample-print"));
  expect(mockPush).toHaveBeenCalledWith({
    pathname: "/request/how-soon",
    params: { plan: "blue_ink", category: "specialized_prototyping", subcategory: "blue_print" },
  });
  expect(await screen.findByTestId("plan-express-blue_ink")).toBeTruthy();
  expect(screen.queryByTestId("plan-sample-viewer")).toBeNull();
});
