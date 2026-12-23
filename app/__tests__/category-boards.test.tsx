import { act, fireEvent, render, screen } from "@testing-library/react-native";
import type { ReactElement } from "react";
import { SafeAreaProvider } from "react-native-safe-area-context";

import CategoryScreen from "@/app/request/[category]";
import { PRODUCT_CATEGORY_SEED } from "@/data/productCategories";
import { clearProductCategoryCache } from "@/lib/api";
import { clearBoardCache } from "@/lib/shopBoards";
import { useCart } from "@/store/cart";
import { usePlatformSettings } from "@/store/platformSettings";
import { usePriorities } from "@/store/priorities";

const mockPush = jest.fn();

/** Which category `[category].tsx` is rendering. Reset in beforeEach. */
let mockOpenCategory = "corporate_event_merch";
/** A query handed over from Home's "See all". Reset in beforeEach. */
let mockQuery: string | undefined;

jest.mock("expo-router", () => ({
  useRouter: () => ({
    push: mockPush,
    replace: jest.fn(),
    back: jest.fn(),
    dismissTo: jest.fn(),
  }),
  useLocalSearchParams: () => ({ category: mockOpenCategory, q: mockQuery }),
  useFocusEffect: (effect: () => void) => {
    // Required inside the factory: jest.mock is hoisted above imports.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { useEffect } = require("react");
    useEffect(effect, [effect]);
  },
}));

jest.mock("@/lib/api", () => {
  const actual = jest.requireActual("@/lib/api");
  const { PRODUCT_CATEGORY_SEED: seed } = jest.requireActual("@/data/productCategories");
  return {
    ...actual,
    getProductCategories: jest.fn(),
    productCategoriesNow: jest.fn(() => seed),
    listCatalog: jest.fn(),
    catalogBoardPage: jest.fn(),
    getCatalogShop: jest.fn(),
  };
});

// eslint-disable-next-line @typescript-eslint/no-require-imports
const api = require("@/lib/api");

const CATALOG = [
  { id: "prod_flyer", name: "Brochures / Flyers", family: "flyer", basePriceMinor: 2500, unit: "pack100" },
  { id: "prod_apparel", name: "Simple Apparel Print", family: "apparel", basePriceMinor: 28000, unit: "piece" },
];

/**
 * One approved shop with one complete listing.
 *
 * What a client may order is what a shop has on its board, so the split on this
 * screen is built from boards rather than from the platform catalog. Custom
 * apparel is listed here; nothing else in the category is, which is exactly the
 * shape the screen has to tell apart.
 */
function listing(subcategoryCode: string, fromPriceMinor: number) {
  return {
    id: `sci_${subcategoryCode}`,
    supplierId: "user_shop",
    supplierServiceId: "svc_merch",
    categoryCode: "corporate_event_merch",
    subcategoryCode,
    name: "Custom apparel",
    description: null,
    basePriceMinor: fromPriceMinor,
    fromPriceMinor,
    effectivePriceMinor: null,
    pricingUnit: "per_unit" as const,
    packageQty: null,
    pricingBasis: "per_unit",
    turnaroundMode: "override" as const,
    turnaroundHours: 72,
    rush: null,
    acceptedFormats: [],
    photos: [],
    prepSteps: [],
    optionGroups: [],
    version: 1,
    serviceVersion: 1,
  };
}

const SHOP = {
  supplierId: "user_shop",
  shopName: "Lovis Printshop",
  shop: { lat: 7.0731, lng: 125.6128, label: "Bajada, Davao City" },
  media: [],
  categories: ["corporate_event_merch"],
  itemCount: 1,
};

const BOARD = {
  ...SHOP,
  services: [
    {
      id: "svc_merch",
      version: 1,
      categoryCode: "corporate_event_merch",
      pricingBasis: "per_unit",
      turnaroundHours: 72,
      acceptedFormats: ["png"],
      items: [listing("custom_apparel", 28000)],
    },
  ],
};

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
  mockOpenCategory = "corporate_event_merch";
  mockQuery = undefined;
  api.getProductCategories.mockResolvedValue(PRODUCT_CATEGORY_SEED);
  api.productCategoriesNow.mockReturnValue(PRODUCT_CATEGORY_SEED);
  clearProductCategoryCache();
  api.listCatalog.mockResolvedValue(CATALOG);
  api.catalogBoardPage.mockResolvedValue({ shops: [SHOP] });
  api.getCatalogShop.mockResolvedValue(BOARD);
  // The boards are cached for a minute across screens, so each test starts
  // from a cold read rather than the previous test's shop.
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

/**
 * The category screen reads one page of the shop list. It used to stop at
 * twelve boards, which put a product listed only on board thirteen under
 * "Quoted by Operations".
 */
function flyerListing(supplierId: string, index: number) {
  return {
    ...listing(index === 12 ? "flyers" : "tarpaulins_outdoor_banners", 500),
    id: `sci_${index}`,
    supplierId,
    categoryCode: "marketing_collateral",
    name: index === 12 ? "Flyers" : "Tarpaulin",
  };
}

function thirteenBoards() {
  const shops = Array.from({ length: 13 }, (_, index) => ({
    ...SHOP,
    supplierId: `shop_${index}`,
    categories: ["marketing_collateral"],
  }));
  api.catalogBoardPage.mockResolvedValue({ shops: shops });
  api.getCatalogShop.mockImplementation(async (supplierId: string) => {
    const index = Number(supplierId.split("_")[1]);
    return {
      ...shops[index],
      services: [
        {
          ...BOARD.services[0],
          categoryCode: "marketing_collateral",
          items: [flyerListing(supplierId, index)],
        },
      ],
    };
  });
}

describe("CategoryScreen with a 13-board directory", () => {
  it("puts a product listed only on board 13 on a press", async () => {
    mockOpenCategory = "marketing_collateral";
    thirteenBoards();
    // The seed labels are enough to draw priced boards while the live tree is slow.
    api.getProductCategories.mockReturnValueOnce(new Promise(() => {}));
    await renderInSafeArea(<CategoryScreen />);

    expect(await screen.findByLabelText(/^Flyers/)).toBeTruthy();
    expect(api.getCatalogShop).toHaveBeenCalledTimes(13);
    // Enquiries open Chat without trying to order an unlisted product.
    await fireEvent.press(screen.getByLabelText("Contact GRIDGO for pricing in Chat"));
    expect(mockPush).toHaveBeenCalledWith("/chat");
  });
});

it.each([true, false])("shares identical hours only across a fully closed list (both closed: %s)", async (bothClosed) => {
  mockOpenCategory = "marketing_collateral";
  const board = (code: string, closed: boolean) => ({
    ...SHOP,
    supplierId: code,
    hours: { isOpenNow: !closed, temporarilyClosed: false, nextOpeningAt: null },
    services: [{ ...BOARD.services[0], items: [listing(code, 500)] }],
  });
  api.catalogBoardPage.mockResolvedValue({ shops: [board("flyers", true), board("brochures", bothClosed)] });
  await renderInSafeArea(<CategoryScreen />);
  await screen.findByLabelText(/^Brochures.*₱/);
  expect(screen.getAllByText("Closed")).toHaveLength(1);
  expect(Boolean(screen.queryByLabelText(/^Flyers.*Shop closed/))).toBe(!bothClosed);
  expect(screen.queryByLabelText(/^Brochures.*Shop closed/)).toBeNull();
});

it("shows the first priced card while the rest load, then adds later prints and the lowest price", async () => {
  mockOpenCategory = "marketing_collateral";
  const pageBoard = (id: string, code: string, price: number) => ({
    ...SHOP, supplierId: id,
    services: [{ ...BOARD.services[0], items: [listing(code, price)] }],
  });
  const later = { shops: [pageBoard("two", "flyers", 500), pageBoard("three", "brochures", 100)], nextCursor: null };
  let finish!: (value: typeof later) => void;
  api.catalogBoardPage
    .mockResolvedValueOnce({ shops: [pageBoard("one", "brochures", 500)], nextCursor: "more" })
    .mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
  await renderInSafeArea(<CategoryScreen />);
  expect(await screen.findByLabelText(/^Brochures.*₱5.50/)).toBeTruthy();
  expect(screen.queryByText(/Contact GRIDGO for pricing/)).toBeNull();
  expect(screen.queryByLabelText(/^Flyers/)).toBeNull();
  await act(() => finish(later));
  expect(await screen.findByLabelText(/^Flyers.*₱/)).toBeTruthy();
  expect(screen.getByLabelText(/^Brochures.*₱1.10/)).toBeTruthy();
  expect(screen.getByText(/Contact GRIDGO for pricing/)).toBeTruthy();
});

it("retains the priced wall and retries a failed cursor from the end of the list", async () => {
  api.catalogBoardPage
    .mockResolvedValueOnce({ shops: [BOARD], nextCursor: "more" })
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValueOnce({ shops: [], nextCursor: null });
  await renderInSafeArea(<CategoryScreen />);
  expect(await screen.findByText("More prints could not load")).toBeTruthy();
  expect(screen.queryByText("Prices not loaded")).toBeNull();
  expect(screen.getByLabelText(/^Custom apparel.*₱/i)).toBeTruthy();
  await fireEvent.press(screen.getByRole("button", { name: "Try again" }));
  expect(await screen.findByText(/Contact GRIDGO for pricing/)).toBeTruthy();
  expect(api.catalogBoardPage).toHaveBeenLastCalledWith("corporate_event_merch", "more", true);
});

it("keeps priced cards and offers a retry before drawing any negative availability claim", async () => {
  api.catalogBoardPage.mockResolvedValue({ shops: [BOARD, { ...SHOP, supplierId: "missing" }] });
  api.getCatalogShop.mockClear().mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce(BOARD);
  await renderInSafeArea(<CategoryScreen />);
  const retry = await screen.findByRole("button", { name: "Try again" });
  expect(screen.getByLabelText(/^Custom apparel.*₱/i)).toBeTruthy();
  expect(screen.queryByText(/Contact GRIDGO for pricing/)).toBeNull();
  await fireEvent.press(retry);
  expect(await screen.findByText(/Contact GRIDGO for pricing/)).toBeTruthy();
  expect(api.getCatalogShop).toHaveBeenCalledTimes(2);
});

// Presses, so it goes last in this file.
describe("CategoryScreen with signage on a board", () => {
  it("still offers a quote for custom work (gridgo-api#226)", async () => {
    mockOpenCategory = "recognition_awards_signage";
    api.getCatalogShop.mockResolvedValue({
      ...BOARD,
      categories: ["recognition_awards_signage"],
      services: [
        {
          ...BOARD.services[0],
          categoryCode: "recognition_awards_signage",
          items: [{ ...listing("business_store_signages", 715000), categoryCode: "recognition_awards_signage", name: "Signage" }],
        },
      ],
    });
    await renderInSafeArea(<CategoryScreen />);

    expect(await screen.findByText("Need custom work?")).toBeTruthy();
    expect(screen.queryByText("Lovis Printshop")).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Request a quote" }));
    expect(mockPush).toHaveBeenCalledWith("/quotes/new?productType=business_store_signages");
  });
});
