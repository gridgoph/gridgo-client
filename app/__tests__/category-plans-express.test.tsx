import { fireEvent, render, screen, within } from "@testing-library/react-native";
import type { ReactElement } from "react";
import { SafeAreaProvider } from "react-native-safe-area-context";

import CategoryScreen from "@/app/request/[category]";
import { clearProductCategoryCache } from "@/lib/api";
import { clearBoardCache } from "@/lib/shopBoards";
import { useCart } from "@/store/cart";
import { usePlatformSettings } from "@/store/platformSettings";
import { usePriorities } from "@/store/priorities";
import { PLANS_BOARD, PLANS_SHOP, PLANS_TREE } from "@/test/plansCategoryFixtures";
import { setFlows } from "@/test/flowSwitches";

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
  mockPush.mockClear();
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  require("@react-native-async-storage/async-storage").clear();
  api.getProductCategories.mockResolvedValue(PLANS_TREE);
  api.productCategoriesNow.mockReturnValue(PLANS_TREE);
  clearProductCategoryCache();
  api.catalogBoardPage.mockResolvedValue({ shops: [PLANS_SHOP] });
  api.getCatalogShop.mockResolvedValue(PLANS_BOARD);
  clearBoardCache();
  useCart.getState().reset();
  usePlatformSettings.getState().reset();
  usePlatformSettings.getState().adopt({
    issueWindowHours: 24,
    serviceFeeRateBps: 1000,
    deliveryFeeBands: [{ maxDistanceMeters: null, feeMinor: 2500 }],
  });
  usePriorities.setState({ ranking: ["quality", "speed", "cost", "distance"], loaded: true });
});

describe("Specialized & Prototyping plan cards (35BF569B)", () => {
  it("draws the three plans as Express cards, keeps the rest ordinary, and hides the quotes", async () => {
    await renderInSafeArea(<CategoryScreen />);

    const blueInk = await screen.findByTestId("plan-express-blue_ink");
    expect(within(blueInk).getByText("Digital Blueprint (White paper)")).toBeTruthy();
    expect(within(blueInk).getByText("EXPRESS")).toBeTruthy();
    expect(within(blueInk).getByText("Blue ink on white paper")).toBeTruthy();
    expect(within(blueInk).getByText("Ready in minutes")).toBeTruthy();
    expect(within(blueInk).getByLabelText("Enlarge the Digital Blueprint (White paper) sample")).toBeTruthy();
    expect(screen.getByTestId("plan-express-whiteprint")).toBeTruthy();
    expect(screen.getByTestId("plan-express-blue_paper")).toBeTruthy();
    expect(screen.getAllByText("EXPRESS")).toHaveLength(3);

    // No plan card says how many working days it takes any more; 3D printing still does.
    for (const type of ["whiteprint", "blue_ink", "blue_paper"]) {
      expect(within(screen.getByTestId(`plan-express-${type}`)).queryByText(/working day/)).toBeNull();
    }
    expect(screen.getAllByText(/working day/)).toHaveLength(1);
    // 3D printing is on a board but is not a plan: the ordinary card.
    expect(screen.getByLabelText(/^3D Printing & Scale Models/)).toBeTruthy();
    expect(screen.queryByTestId("plan-express-three_d_printing_scale_models")).toBeNull();

    // Packaging is quoted by Operations: hidden here for now, heading kept.
    expect(screen.getByText("GRIDGO PRINTS THESE NOW")).toBeTruthy();
    expect(screen.queryByText("QUOTED BY OPERATIONS")).toBeNull();
    expect(screen.queryByText("Packaging & Box Production")).toBeNull();
    expect(screen.queryByText("No fixed price for custom work?")).toBeNull();
  });

  it("asks how soon for Blue paper when that card is tapped, carrying the card", async () => {
    await renderInSafeArea(<CategoryScreen />);

    await fireEvent.press(await screen.findByLabelText(/^Digital Blueprint \(Blue paper\), Express/));
    expect(mockPush).toHaveBeenCalledWith({
      pathname: "/request/how-soon",
      params: { plan: "blue_paper", category: "specialized_prototyping", subcategory: "digital_blueprint_white_paper" },
    });
  });

  it("keeps the scheduling flow for a specialty product that is not a plan", async () => {
    await renderInSafeArea(<CategoryScreen />);

    await fireEvent.press(await screen.findByLabelText(/^3D Printing & Scale Models/));
    expect(mockPush).not.toHaveBeenCalledWith(expect.objectContaining({ pathname: "/express" }));
    expect(mockPush).not.toHaveBeenCalledWith(expect.objectContaining({ pathname: "/request/how-soon" }));
  });
});

it("opens plans in the one order flow from a plan card", async () => {
  setFlows({ one: true });
  await renderInSafeArea(<CategoryScreen />);

  await fireEvent.press(await screen.findByLabelText(/^Digital Blueprint \(Blue paper\), Express/));
  expect(mockPush).toHaveBeenCalledTimes(1);
  expect(mockPush).toHaveBeenCalledWith({ pathname: "/services", params: { category: "specialized_prototyping", product: "ap_plans" } });
});
