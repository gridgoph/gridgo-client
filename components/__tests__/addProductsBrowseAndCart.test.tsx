import { cleanup, fireEvent, render, screen, within } from "@testing-library/react-native";
import type { ReactElement } from "react";
import { SafeAreaProvider } from "react-native-safe-area-context";

import CheckoutScreen from "@/app/checkout";
import { CategorySampleCard, CategorySampleRow } from "@/components/CategorySample";
import { OtherListingRow } from "@/components/OtherListingRow";
import { TopPickCard } from "@/components/TopPickCard";
import type { Cart, CartLineRecord, MatchListing, MatchResult } from "@/lib/api";
import { hydrateCartListings } from "@/lib/listingCache";
import type { ProductSubcategory } from "@/lib/productCategories";
import { useCart } from "@/store/cart";
import { useCheckoutPayment } from "@/store/checkoutPayment";
import { usePlatformSettings } from "@/store/platformSettings";
import {
  BUSINESS_CARDS,
  CUSTOM_PACK_UNIT,
  FLYERS_MIN_200,
  FLYERS_PARTIAL,
  ID_PHOTOS,
  LEGACY_FLYERS,
  OLD_SERVER_LISTING,
  SHIRTS_DOZEN,
  SHIRTS_PER_SHIRT,
} from "@/test/addProductsFixtures";
import { withQuote } from "@/test/cartQuote";

jest.mock("expo-router", () => ({
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), navigate: jest.fn(), back: jest.fn() }),
  useFocusEffect: (effect: () => void) => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { useEffect } = require("react");
    useEffect(effect, [effect]);
  },
}));

jest.mock("@/lib/api", () => {
  const actual = jest.requireActual("@/lib/api");
  return {
    ...actual,
    getSettings: jest.fn(),
    getCart: jest.fn(),
    getCatalogShop: jest.fn(),
    setCartFulfilment: jest.fn(),
    setCartDropoffs: jest.fn(),
    listAddresses: jest.fn(),
    updateCartLine: jest.fn(),
    removeCartLine: jest.fn(),
    checkoutCart: jest.fn(),
  };
});

// eslint-disable-next-line @typescript-eslint/no-require-imports
const api = require("@/lib/api");

const SETTINGS = {
  issueWindowHours: 24,
  serviceFeeRateBps: 1000,
  deliveryFeeBands: [{ maxDistanceMeters: null, feeMinor: 2500 }],
};

function subcategory(code: string, name: string): ProductSubcategory {
  return { code, name, examples: "Printed to order", productFamilyIds: [] };
}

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
  useCheckoutPayment.getState().reset();
  usePlatformSettings.getState().reset();
  usePlatformSettings.getState().adopt(SETTINGS);
  api.getSettings.mockResolvedValue(SETTINGS);
  api.getCatalogShop.mockResolvedValue(null);
  api.listAddresses.mockResolvedValue([]);
  api.updateCartLine.mockReset();
});

afterEach(async () => {
  await cleanup();
});

describe("Browse cards and match cards with Add products fields", () => {
  it("shows unit name, minimum, and CEO combined summary line on CategorySampleRow and CategorySampleCard", async () => {
    await render(
      <CategorySampleRow
        subcategory={subcategory("flyers", "Flyers")}
        listing={FLYERS_PARTIAL}
        onPress={() => undefined}
      />,
    );
    expect(screen.getByText("From ₱330.00")).toBeTruthy();
    expect(screen.getByText("per pack of 100")).toBeTruthy();
    expect(screen.getByText("per 100 · min 100 · 2–3 days")).toBeTruthy();

    await cleanup();
    await render(
      <CategorySampleRow
        subcategory={subcategory("id_photos", "ID photos")}
        listing={ID_PHOTOS}
        onPress={() => undefined}
      />,
    );
    expect(screen.getByText("From ₱55.00")).toBeTruthy();
    expect(screen.getByText("per set")).toBeTruthy();
    expect(screen.getByText("per set · same day")).toBeTruthy();

    await cleanup();
    await render(
      <CategorySampleCard
        subcategory={subcategory("business_cards", "Business cards")}
        listing={BUSINESS_CARDS}
        onPress={() => undefined}
      />,
    );
    expect(screen.getByText("From ₱495.00")).toBeTruthy();
    expect(screen.getByText("per box of 100 · min 100")).toBeTruthy();

    await cleanup();
    await render(
      <CategorySampleCard
        subcategory={subcategory("custom_apparel", "Shirts")}
        listing={SHIRTS_PER_SHIRT}
        onPress={() => undefined}
      />,
    );
    expect(screen.getByText("From ₱275.00")).toBeTruthy();
    expect(screen.getByText("per shirt · min 12")).toBeTruthy();

    await cleanup();
    await render(
      <CategorySampleCard
        subcategory={subcategory("flyers", "Flyers")}
        listing={CUSTOM_PACK_UNIT}
        onPress={() => undefined}
      />,
    );
    expect(screen.getByText("From ₱1,320.00")).toBeTruthy();
    expect(screen.getByText("per ream of 500 · min 500")).toBeTruthy();
  });

  it("keeps legacy and old-server browse cards unchanged", async () => {
    await render(
      <CategorySampleRow
        subcategory={subcategory("flyers", "Classic Flyers")}
        listing={LEGACY_FLYERS}
        onPress={() => undefined}
      />,
    );
    expect(screen.getByText("Prints in 2 working days")).toBeTruthy();
    expect(screen.getByText("per pack of 100")).toBeTruthy();
    expect(screen.queryByText(/min \d+/)).toBeNull();

    await cleanup();
    await render(
      <CategorySampleCard
        subcategory={subcategory("flyers", "Older Server Flyers")}
        listing={OLD_SERVER_LISTING}
        onPress={() => undefined}
      />,
    );
    expect(screen.getByText("From ₱440.00")).toBeTruthy();
    expect(screen.getByText("each")).toBeTruthy();
    expect(screen.queryByText(/min \d+/)).toBeNull();
  });

  it("shows unit name and minimum on TopPickCard and OtherListingRow", async () => {
    const topListing: MatchListing = {
      ...FLYERS_PARTIAL,
      readyBy: "2026-12-10T09:00:00.000Z",
      placeInLine: 1,
    };
    const match: MatchResult = {
      shop: { label: "Shop A" },
      queue: { jobsAhead: 0, estimatedHours: 30 },
      reasons: [],
      listings: [topListing],
      alternativesCount: 0,
      score: {
        total: 100,
        weights: { quality: 1, speed: 0, cost: 0, distance: 0 },
        factors: { quality: 100, speed: 100, cost: 100, distance: 100 },
      },
    };

    await render(<TopPickCard match={match} listing={topListing} onPress={() => undefined} />);
    expect(screen.getByText("From ₱330.00 per pack of 100")).toBeTruthy();
    expect(screen.getByText("min 100")).toBeTruthy();

    await cleanup();
    await render(
      <OtherListingRow
        listing={{ ...SHIRTS_DOZEN, readyBy: "2026-12-12T09:00:00.000Z", placeInLine: 2 }}
        onPress={() => undefined}
      />,
    );
    expect(screen.getByText("From ₱2,640.00 per dozen")).toBeTruthy();
    expect(screen.getByText("min 36")).toBeTruthy();
  });
});

describe("Cart line on CheckoutScreen with Add products fields", () => {
  it("shows the unit name and quantity in pieces and enforces the shop minimum on the stepper", async () => {
    const line: CartLineRecord = {
      id: "cline_ap_1",
      supplierId: "supplier",
      catalogItemId: FLYERS_MIN_200.id,
      quantity: 2,
      optionIds: ["sco_a6_1"],
      measurement: null,
      structuredSpec: {},
      artworkFileId: "file_art",
      mockupFileId: null,
      dropoff: null,
      sortOrder: 0,
      listing: {
        ...FLYERS_MIN_200,
        effectivePriceMinor: 30000,
        clientEffectivePriceMinor: 33000,
      },
      lineSubtotalMinor: 60000,
      clientLineSubtotalMinor: 66000,
    };
    const basket: Cart = withQuote({
      id: "cart_ap",
      state: "draft",
      version: 1,
      serviceLevel: "standard",
      scheduledFor: null,
      fulfillmentMode: "pickup",
      defaultDropoff: null,
      lines: [line],
      checkedOutOrderId: null,
      createdAt: "2026-12-06T00:00:00.000Z",
      updatedAt: "2026-12-06T00:00:00.000Z",
    });

    api.getCart.mockResolvedValue(basket);
    api.updateCartLine.mockResolvedValue({
      ...basket,
      lines: [{ ...line, quantity: 3, lineSubtotalMinor: 90000, clientLineSubtotalMinor: 99000 }],
    });
    useCart.setState({ cartId: basket.id, cart: basket, loading: false, busy: false, error: null, hydrated: true });

    await renderInSafeArea(<CheckoutScreen />);
    await screen.findByText("WHAT GRIDGO IS PRINTING");

    const lineCard = screen.getByLabelText("Flyers. Change what you picked.");
    expect(within(lineCard).getByText("₱660.00")).toBeTruthy();
    expect(within(lineCard).getByText("2 packs · 200 pieces · per pack of 100")).toBeTruthy();
    expect(screen.queryByText(/₱330\.00/)).toBeNull();
    expect(screen.getByLabelText("One fewer pack of Flyers").props.accessibilityState.disabled).toBe(true);

    // Stepping up sends quantity: 3 (ordered units = packs) to the server.
    await fireEvent.press(screen.getByLabelText("One more pack of Flyers"));
    expect(api.updateCartLine).toHaveBeenCalledWith("cart_ap", "cline_ap_1", { quantity: 3 });
  });

  it("shows no stale unit peso rate after editing a line whose cached listing still holds the old option price (B2)", async () => {
    const previousLine: CartLineRecord = {
      id: "cline_edit_stale",
      supplierId: "supplier",
      catalogItemId: FLYERS_PARTIAL.id,
      quantity: 1,
      optionIds: ["sco_2"],
      measurement: null,
      structuredSpec: {},
      artworkFileId: "file_art",
      mockupFileId: null,
      dropoff: null,
      sortOrder: 0,
      listing: {
        ...FLYERS_PARTIAL,
        effectivePriceMinor: 30000,
        clientEffectivePriceMinor: 33000,
      },
      lineSubtotalMinor: 30000,
      clientLineSubtotalMinor: 33000,
    };
    const previousCart: Cart = withQuote({
      id: "cart_stale",
      state: "draft",
      version: 1,
      serviceLevel: "standard",
      scheduledFor: null,
      fulfillmentMode: "pickup",
      defaultDropoff: null,
      lines: [previousLine],
      checkedOutOrderId: null,
      createdAt: "2026-12-06T00:00:00.000Z",
      updatedAt: "2026-12-06T00:00:00.000Z",
    });

    // Server answers PATCH with a compact listing stub (no photos) carrying the new A4 price (₱990).
    // hydrateCartListings keeps the previous full listing whose clientEffectivePriceMinor is still ₱330.
    const editedCompactCart: Cart = withQuote({
      ...previousCart,
      version: 2,
      lines: [
        {
          ...previousLine,
          optionIds: ["sco_4"],
          lineSubtotalMinor: 90000,
          clientLineSubtotalMinor: 99000,
          listing: {
            id: FLYERS_PARTIAL.id,
            name: FLYERS_PARTIAL.name,
            supplierId: FLYERS_PARTIAL.supplierId,
            subcategoryCode: FLYERS_PARTIAL.subcategoryCode,
            pricingUnit: FLYERS_PARTIAL.pricingUnit,
            measureUnit: null,
            fromPriceMinor: 30000,
            effectivePriceMinor: 90000,
            clientFromPriceMinor: 33000,
            clientEffectivePriceMinor: 99000,
            optionGroups: FLYERS_PARTIAL.optionGroups,
          } as unknown as CartLineRecord["listing"],
        },
      ],
    });

    const hydrated = hydrateCartListings(editedCompactCart, previousCart);
    // Confirm the reviewer's exact stale-listing condition occurred.
    expect(hydrated.lines[0].listing?.clientEffectivePriceMinor).toBe(33000);

    api.getCart.mockResolvedValue(hydrated);
    useCart.setState({
      cartId: hydrated.id,
      cart: hydrated,
      loading: false,
      busy: false,
      error: null,
      hydrated: true,
    });

    await renderInSafeArea(<CheckoutScreen />);
    await screen.findByText("WHAT GRIDGO IS PRINTING");

    const lineCard = screen.getByLabelText("Flyers. Change what you picked.");
    expect(within(lineCard).getByText("₱990.00")).toBeTruthy();
    expect(within(lineCard).getByText("1 pack · 100 pieces · per pack of 100")).toBeTruthy();
    expect(screen.queryByText(/₱330\.00/)).toBeNull();
  });

  it("never shows a per-unit peso rate that fails to multiply to the bracket-fee line total (B2)", async () => {
    const line: CartLineRecord = {
      id: "cline_bracket_dozen",
      supplierId: "supplier",
      catalogItemId: SHIRTS_DOZEN.id,
      quantity: 2,
      optionIds: ["sco_dz_2"],
      measurement: null,
      structuredSpec: {},
      artworkFileId: "file_art",
      mockupFileId: null,
      dropoff: null,
      sortOrder: 0,
      listing: {
        ...SHIRTS_DOZEN,
        minimumOrderQuantity: 1,
        minimumOrderPieces: 12,
        effectivePriceMinor: 300000,
        clientEffectivePriceMinor: 415000,
      },
      lineSubtotalMinor: 600000,
      clientLineSubtotalMinor: 790000,
    };
    const basket: Cart = withQuote({
      id: "cart_bracket",
      state: "draft",
      version: 1,
      serviceLevel: "standard",
      scheduledFor: null,
      fulfillmentMode: "pickup",
      defaultDropoff: null,
      lines: [line],
      checkedOutOrderId: null,
      createdAt: "2026-12-06T00:00:00.000Z",
      updatedAt: "2026-12-06T00:00:00.000Z",
    });

    api.getCart.mockResolvedValue(basket);
    useCart.setState({ cartId: basket.id, cart: basket, loading: false, busy: false, error: null, hydrated: true });

    await renderInSafeArea(<CheckoutScreen />);
    await screen.findByText("WHAT GRIDGO IS PRINTING");

    const lineCard = screen.getByLabelText("Shirts. Change what you picked.");
    expect(within(lineCard).getByText("₱7,900.00")).toBeTruthy();
    expect(within(lineCard).getByText("2 dozen · 24 pieces · per dozen")).toBeTruthy();
    expect(screen.queryByText(/₱4,150\.00/)).toBeNull();
  });

  it("explains an under-minimum Add products cart line in pieces and units", async () => {
    const line: CartLineRecord = {
      id: "cline_ap_under",
      supplierId: "supplier",
      catalogItemId: FLYERS_MIN_200.id,
      quantity: 1,
      optionIds: ["sco_a6_1"],
      measurement: null,
      structuredSpec: {},
      artworkFileId: "file_art",
      mockupFileId: null,
      dropoff: null,
      sortOrder: 0,
      listing: FLYERS_MIN_200,
      lineSubtotalMinor: null,
      clientLineSubtotalMinor: null,
    };
    const basket: Cart = withQuote({
      id: "cart_ap_under",
      state: "draft",
      version: 1,
      serviceLevel: "standard",
      scheduledFor: null,
      fulfillmentMode: "pickup",
      defaultDropoff: null,
      lines: [line],
      checkedOutOrderId: null,
      createdAt: "2026-12-06T00:00:00.000Z",
      updatedAt: "2026-12-06T00:00:00.000Z",
    });

    api.getCart.mockResolvedValue(basket);
    useCart.setState({ cartId: basket.id, cart: basket, loading: false, busy: false, error: null, hydrated: true });

    await renderInSafeArea(<CheckoutScreen />);
    await screen.findByText("WHAT GRIDGO IS PRINTING");

    expect(
      screen.getByText("No price at this quantity — minimum order is 200 pieces (2 packs)."),
    ).toBeTruthy();
    expect(screen.getByLabelText("One fewer pack of Flyers").props.accessibilityState.disabled).toBe(true);
    expect(screen.getByLabelText("One more pack of Flyers").props.accessibilityState.disabled).toBe(false);
  });
});
