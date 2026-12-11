import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import type { ReactElement } from "react";
import { SafeAreaProvider } from "react-native-safe-area-context";

import MatchScreen from "@/app/request/match";
import { PRODUCT_CATEGORY_SEED } from "@/data/productCategories";
import { forgetJobLines, recordJobLine } from "@/lib/jobLines";
import { clearMatchPrefetch } from "@/lib/matchPrefetch";
import { cartLineCount, useCart } from "@/store/cart";
import { useOrderRanking } from "@/store/orderRanking";
import { usePriorities } from "@/store/priorities";
import { useReorderJob } from "@/store/reorderJob";
import { ZONE_BANDS, topPickMatch } from "@/test/matchFixtures";
import { basket, basketLine } from "@/test/otherShopFixtures";

/*
  The reported bug: Docs → Booklets → match → Proceed → Add to my order. The
  listing sheet replaces itself with Artwork, so one Back is this screen again,
  and its Cancel went Home with the booklet still in the basket (badge 1).
  The double-press test stays last (RNTL 14, see AGENTS.md).
*/

const mockDismissTo = jest.fn();

jest.mock("expo-router", () => ({
  useFocusEffect: () => undefined,
  useRouter: () => ({
    push: jest.fn(),
    back: jest.fn(),
    replace: jest.fn(),
    dismissTo: mockDismissTo,
    canGoBack: () => true,
  }),
  useLocalSearchParams: () => ({
    subcategory: "tarpaulins_outdoor_banners",
    category: "marketing_collateral",
  }),
  Redirect: () => null,
}));

jest.mock("@/lib/api", () => {
  const actual = jest.requireActual("@/lib/api");
  const { PRODUCT_CATEGORY_SEED: seed } = jest.requireActual("@/data/productCategories");
  return {
    ...actual,
    productCategoriesNow: jest.fn(() => seed),
    getProductCategories: jest.fn(),
    matchShop: jest.fn(),
    removeCartLine: jest.fn(),
  };
});

// eslint-disable-next-line @typescript-eslint/no-require-imports
const api = require("@/lib/api");
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { usePlatformSettings } = require("@/store/platformSettings");

const EARLIER = basketLine({ name: "Stickers" });
const THIS_JOB = basketLine({ name: "Booklets" });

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
  mockDismissTo.mockClear();
  api.productCategoriesNow.mockReturnValue(PRODUCT_CATEGORY_SEED);
  api.getProductCategories.mockResolvedValue(PRODUCT_CATEGORY_SEED);
  api.matchShop.mockReset();
  api.matchShop.mockResolvedValue(topPickMatch());
  api.removeCartLine.mockReset();
  api.removeCartLine.mockResolvedValue(basket({ lines: [EARLIER] }));
  clearMatchPrefetch();
  forgetJobLines();
  useCart.getState().reset();
  useOrderRanking.getState().clear();
  usePlatformSettings.getState().reset();
  usePlatformSettings.getState().adopt({ issueWindowHours: 24, serviceFeeRateBps: 1000, deliveryFeeBands: ZONE_BANDS });
  usePriorities.setState({ ranking: ["quality", "speed", "cost", "distance"], loaded: true });
  // An earlier job's stickers, then this job (`beginPrintJob`) and its booklet.
  recordJobLine(useReorderJob.getState().generation, EARLIER.id);
  useReorderJob.getState().clear();
  useCart.setState({ hydrated: true, cartId: "cart_held", cart: basket({ lines: [EARLIER, THIS_JOB] }) });
});

describe("Cancel on the match, after this job added to the basket", () => {
  it("goes straight Home and keeps the basket when this job added nothing", async () => {
    await renderInSafeArea(<MatchScreen />);
    await screen.findByText("TOP PICK");

    fireEvent.press(screen.getByRole("button", { name: "Cancel" }));

    expect(mockDismissTo).toHaveBeenCalledWith("/(tabs)/home");
    expect(api.removeCartLine).not.toHaveBeenCalled();
    expect(cartLineCount(useCart.getState())).toBe(2);
  });

  it("asks before taking this job's line out, naming it", async () => {
    recordJobLine(useReorderJob.getState().generation, THIS_JOB.id);
    await renderInSafeArea(<MatchScreen />);
    await screen.findByText("TOP PICK");

    fireEvent.press(screen.getByRole("button", { name: "Cancel" }));

    expect(await screen.findByText("Cancel this print?")).toBeTruthy();
    expect(screen.getByText("Booklets comes out of your order. Anything else in your order stays.")).toBeTruthy();
    expect(mockDismissTo).not.toHaveBeenCalled();
    expect(api.removeCartLine).not.toHaveBeenCalled();
  });

  it("takes only this job's line out of the basket, then goes Home", async () => {
    recordJobLine(useReorderJob.getState().generation, THIS_JOB.id);
    await renderInSafeArea(<MatchScreen />);
    await screen.findByText("TOP PICK");

    fireEvent.press(screen.getByRole("button", { name: "Cancel" }));
    fireEvent.press(await screen.findByRole("button", { name: "Cancel and remove" }));

    await waitFor(() => expect(mockDismissTo).toHaveBeenCalledWith("/(tabs)/home"));
    expect(api.removeCartLine.mock.calls).toEqual([["cart_held", THIS_JOB.id]]);
    expect(useCart.getState().cart?.lines.map((line) => line.id)).toEqual([EARLIER.id]);
    expect(cartLineCount(useCart.getState())).toBe(1);
  });
});
