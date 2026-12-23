import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react-native";
import type { ReactElement } from "react";
import { SafeAreaProvider } from "react-native-safe-area-context";

import ListingScreen from "@/app/request/listing";
import { clearListingCache, rememberListing } from "@/lib/listingCache";
import { useCart } from "@/store/cart";
import { useListingDraft } from "@/store/listingDraft";
import { useListingQuote } from "@/store/listingQuote";
import { usePlatformSettings } from "@/store/platformSettings";
import {
  bracketFeeListing,
  FLYERS_MIN_200,
  FLYERS_PARTIAL,
  FLYERS_PER_PIECE,
  LEGACY_FLYERS,
  OLD_SERVER_LISTING,
  SHIRTS_DOZEN,
  STICKERS_EXTRA,
} from "@/test/addProductsFixtures";

let mockParams: Record<string, string> = { itemId: FLYERS_PARTIAL.id };
const mockReplace = jest.fn();

jest.mock("expo-router", () => ({
  useFocusEffect: (effect: () => void) => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { useEffect } = require("react");
    useEffect(effect, [effect]);
  },
  useRouter: () => ({ push: jest.fn(), replace: mockReplace, back: jest.fn() }),
  useLocalSearchParams: () => mockParams,
}));

jest.mock("@/hooks/useLiveRefresh", () => ({ useLiveRefresh: jest.fn() }));

jest.mock("@/lib/api", () => {
  const actual = jest.requireActual("@/lib/api");
  return {
    ...actual,
    getCatalogItem: jest.fn(),
    getSettings: jest.fn(),
    catalogQuote: jest.fn(),
    addCartLine: jest.fn(),
    updateCartLine: jest.fn(),
    createCart: jest.fn(),
    recordFunnel: jest.fn(),
  };
});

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

const SETTINGS = {
  issueWindowHours: 24,
  serviceFeeRateBps: 1000,
  deliveryFeeBands: [{ maxDistanceMeters: null, feeMinor: 2500 }],
};

beforeEach(() => {
  // Exercise the real quote debounce without racing CI wall time.
  jest.useFakeTimers();
  mockReplace.mockReset();
  clearListingCache();
  useListingDraft.getState().clear();
  useListingQuote.getState().reset();
  useCart.getState().reset();
  usePlatformSettings.getState().reset();
  usePlatformSettings.getState().adopt(SETTINGS);
  api.getCatalogItem.mockReset();
  api.getCatalogItem.mockReturnValue(new Promise(() => {}));
  api.getSettings.mockReset();
  api.getSettings.mockResolvedValue(SETTINGS);
  api.catalogQuote.mockReset();
  api.catalogQuote.mockReturnValue(new Promise(() => {}));
  api.addCartLine.mockReset();
  api.updateCartLine.mockReset();
  api.createCart.mockReset();
});

afterEach(async () => {
  await cleanup();
  jest.useRealTimers();
});

describe("ListingScreen with Add products table choices", () => {
  it("groups a two-axis listing into row and column controls, filters to priced pairs, and confirms price against the server quote", async () => {
    mockParams = { itemId: FLYERS_PARTIAL.id };
    rememberListing(FLYERS_PARTIAL);
    api.catalogQuote.mockImplementation(async (input: { optionIds: string[]; quantity: number }) => {
      const prices: Record<string, number> = { sco_2: 33000, sco_3: 71500, sco_4: 99000 };
      const unit = prices[input.optionIds[0]];
      return {
        catalogItemId: FLYERS_PARTIAL.id,
        version: 1,
        serviceVersion: 1,
        quantity: input.quantity,
        clientUnitRateMinor: unit,
        clientLineSubtotalMinor: unit * input.quantity,
        billableMilliUnits: input.quantity * 1000,
        minimumMeasurementApplied: false,
      };
    });

    await renderInSafeArea(<ListingScreen />);
    await screen.findByText("Add to my order");

    // Unit, minimum and combined CEO summary line.
    expect(within(screen.getByTestId("listing-unit-price")).getByText("per pack of 100")).toBeTruthy();
    expect(screen.getByText("per 100 · min 100 · 2–3 days")).toBeTruthy();
    expect(screen.getByText("Minimum order: 100 pieces (1 pack).")).toBeTruthy();

    // Row control offers only priced rows (A6, A5, A4) — never unpriced Short.
    expect(screen.getByRole("header", { name: /Step 1\. size\. Choose one/i })).toBeTruthy();
    expect(screen.getByRole("header", { name: /Step 2\. option\. Choose one/i })).toBeTruthy();
    expect(screen.getByLabelText("A6, Size")).toBeTruthy();
    expect(screen.getByLabelText("A5, Size")).toBeTruthy();
    expect(screen.getByLabelText("A4, Size")).toBeTruthy();
    expect(screen.queryByLabelText("Short, Size")).toBeNull();
    expect(screen.getByLabelText("One side, Option")).toBeTruthy();
    expect(screen.getByLabelText("Two sides, Option")).toBeTruthy();

    // Picking A5 limits columns to priced ones (Two sides only; One side disappears).
    await fireEvent.press(screen.getByLabelText("A5, Size"));
    expect(screen.queryByLabelText("One side, Option")).toBeNull();
    expect(screen.getByLabelText("Two sides, Option")).toBeTruthy();
    expect(api.catalogQuote).not.toHaveBeenCalled();

    // Picking Two sides completes the pair, quotes the server's option id, and updates header & commit bar to ₱715.00.
    await fireEvent.press(screen.getByLabelText("Two sides, Option"));
    await waitFor(() =>
      expect(api.catalogQuote).toHaveBeenCalledWith(
        expect.objectContaining({
          catalogItemId: FLYERS_PARTIAL.id,
          quantity: 1,
          optionIds: ["sco_3"],
        }),
      ),
    );
    await waitFor(() =>
      expect(within(screen.getByTestId("listing-printing")).getByText("₱715.00")).toBeTruthy(),
    );
    expect(screen.getAllByText("₱715.00").length).toBeGreaterThanOrEqual(2);

    // Switching row to A4 clears incompatible Two sides and offers One side.
    await fireEvent.press(screen.getByLabelText("A4, Size"));
    expect(screen.queryByLabelText("Two sides, Option")).toBeNull();
    expect(screen.getByLabelText("One side, Option")).toBeTruthy();

    await fireEvent.press(screen.getByLabelText("One side, Option"));
    await waitFor(() =>
      expect(api.catalogQuote).toHaveBeenCalledWith(
        expect.objectContaining({
          catalogItemId: FLYERS_PARTIAL.id,
          quantity: 1,
          optionIds: ["sco_4"],
        }),
      ),
    );
    await waitFor(() =>
      expect(within(screen.getByTestId("listing-printing")).getByText("₱990.00")).toBeTruthy(),
    );
  });

  it("limits rows when a column is picked first (reverse direction)", async () => {
    mockParams = { itemId: FLYERS_PARTIAL.id };
    rememberListing(FLYERS_PARTIAL);

    await renderInSafeArea(<ListingScreen />);
    await screen.findByText("Add to my order");

    await fireEvent.press(screen.getByLabelText("Two sides, Option"));
    expect(screen.getByLabelText("A5, Size")).toBeTruthy();
    expect(screen.queryByLabelText("A6, Size")).toBeNull();
    expect(screen.queryByLabelText("A4, Size")).toBeNull();
  });

  it("shows missing-axis validation when tapping Add to my order before picking both axes, then adds the server option", async () => {
    mockParams = { itemId: FLYERS_PARTIAL.id };
    rememberListing(FLYERS_PARTIAL);
    useCart.setState({ cartId: "cart_1", cart: null, hydrated: true });
    api.addCartLine.mockResolvedValue({
      id: "cart_1",
      state: "draft",
      version: 1,
      serviceLevel: "standard",
      scheduledFor: null,
      fulfillmentMode: "delivery",
      defaultDropoff: null,
      checkedOutOrderId: null,
      createdAt: "",
      updatedAt: "",
      lines: [
        {
          id: "cline_new",
          supplierId: "supplier",
          catalogItemId: FLYERS_PARTIAL.id,
          quantity: 1,
          optionIds: ["sco_3"],
          measurement: null,
          structuredSpec: {},
          artworkFileId: null,
          mockupFileId: null,
          dropoff: null,
          sortOrder: 0,
          listing: FLYERS_PARTIAL,
          lineSubtotalMinor: 65000,
          clientLineSubtotalMinor: 71500,
        },
      ],
    });

    await renderInSafeArea(<ListingScreen />);
    await screen.findByText("Add to my order");

    await fireEvent.press(screen.getByLabelText("Add to my order"));
    expect(screen.getByText("Choose an option for Size.")).toBeTruthy();
    expect(screen.getByText("Choose an option.")).toBeTruthy();
    expect(api.addCartLine).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByLabelText("A5, Size"));
    await fireEvent.press(screen.getByLabelText("Two sides, Option"));
    await fireEvent.press(screen.getByLabelText("Add to my order"));

    await waitFor(() =>
      expect(api.addCartLine).toHaveBeenCalledWith(
        "cart_1",
        expect.objectContaining({
          catalogItemId: FLYERS_PARTIAL.id,
          optionIds: ["sco_3"],
          quantity: 1,
        }),
      ),
    );
  });

  it("starts at and enforces minimumOrderQuantity in ordered units while showing minimum in pieces", async () => {
    mockParams = { itemId: FLYERS_MIN_200.id };
    rememberListing(FLYERS_MIN_200);
    api.catalogQuote.mockImplementation(async (input: { quantity: number }) => ({
      catalogItemId: FLYERS_MIN_200.id,
      version: 1,
      serviceVersion: 1,
      quantity: input.quantity,
      clientUnitRateMinor: 33000,
      clientLineSubtotalMinor: 33000 * input.quantity,
      billableMilliUnits: input.quantity * 1000,
      minimumMeasurementApplied: false,
    }));

    await renderInSafeArea(<ListingScreen />);
    await screen.findByText("Add to my order");

    // 2 packs = 200 pieces; minus disabled at the floor.
    expect(screen.getByText("2")).toBeTruthy();
    expect(screen.getByLabelText("One fewer").props.accessibilityState.disabled).toBe(true);
    expect(screen.getAllByText("2 packs · 200 pieces").length).toBeGreaterThan(0);
    expect(screen.getByText("per 100 · min 200 · 2–3 days")).toBeTruthy();
    expect(screen.getByText("Minimum order: 200 pieces (2 packs).")).toBeTruthy();

    await fireEvent.press(screen.getByLabelText("A6, Size"));
    await fireEvent.press(screen.getByLabelText("One side, Option"));

    await waitFor(() =>
      expect(api.catalogQuote).toHaveBeenCalledWith(
        expect.objectContaining({
          catalogItemId: FLYERS_MIN_200.id,
          optionIds: ["sco_a6_1"],
          quantity: 2,
        }),
      ),
    );
    await waitFor(() =>
      expect(within(screen.getByTestId("listing-printing")).getByText("₱660.00")).toBeTruthy(),
    );

    // Stepping up sends quantity: 3 packs (= 300 pieces).
    await fireEvent.press(screen.getByLabelText("One more"));
    expect(screen.getAllByText("3 packs · 300 pieces").length).toBeGreaterThan(0);
    await waitFor(() =>
      expect(api.catalogQuote).toHaveBeenCalledWith(
        expect.objectContaining({
          catalogItemId: FLYERS_MIN_200.id,
          optionIds: ["sco_a6_1"],
          quantity: 3,
        }),
      ),
    );
    await waitFor(() =>
      expect(within(screen.getByTestId("listing-printing")).getByText("₱990.00")).toBeTruthy(),
    );
  });

  it("enforces dozen and per-piece minimums cleanly", async () => {
    mockParams = { itemId: SHIRTS_DOZEN.id };
    rememberListing(SHIRTS_DOZEN);

    await renderInSafeArea(<ListingScreen />);
    await screen.findByText("Add to my order");

    expect(screen.getByText("per dozen")).toBeTruthy();
    expect(screen.getByText("per dozen · min 36 · 4–7 days")).toBeTruthy();
    expect(screen.getByText("3")).toBeTruthy();
    expect(screen.getByLabelText("One fewer").props.accessibilityState.disabled).toBe(true);
    expect(screen.getAllByText("3 dozen · 36 pieces").length).toBeGreaterThan(0);
    expect(screen.getByText("Minimum order: 36 pieces (3 dozen).")).toBeTruthy();

    await cleanup();
    clearListingCache();
    useListingDraft.getState().clear();
    mockParams = { itemId: FLYERS_PER_PIECE.id };
    rememberListing(FLYERS_PER_PIECE);

    await renderInSafeArea(<ListingScreen />);
    await screen.findByText("Add to my order");

    expect(screen.getByText("per piece")).toBeTruthy();
    expect(screen.getByText("100")).toBeTruthy();
    expect(screen.getByLabelText("One fewer").props.accessibilityState.disabled).toBe(true);
    expect(screen.getAllByText("100 pieces").length).toBeGreaterThan(0);
    expect(screen.getByText("Minimum order: 100 pieces.")).toBeTruthy();
  });

  it("renders an extra-axis listing (Stickers sheet size) as a third control and quotes the chosen triple", async () => {
    mockParams = { itemId: STICKERS_EXTRA.id };
    rememberListing(STICKERS_EXTRA);
    api.catalogQuote.mockImplementation(async (input: { optionIds: string[]; quantity: number }) => {
      const prices: Record<string, number> = { sco_st_1: 3300, sco_st_2: 5500, sco_st_3: 13200 };
      const unit = prices[input.optionIds[0]];
      return {
        catalogItemId: STICKERS_EXTRA.id,
        version: 1,
        serviceVersion: 1,
        quantity: input.quantity,
        clientUnitRateMinor: unit,
        clientLineSubtotalMinor: unit * input.quantity,
        billableMilliUnits: input.quantity * 1000,
        minimumMeasurementApplied: false,
      };
    });

    await renderInSafeArea(<ListingScreen />);
    await screen.findByText("Add to my order");

    expect(screen.getByText("per sheet")).toBeTruthy();
    expect(screen.getByText("per sheet · next day")).toBeTruthy();
    expect(screen.getByRole("header", { name: /Step 1\. sticker\. Choose one/i })).toBeTruthy();
    expect(screen.getByRole("header", { name: /Step 2\. option\. Choose one/i })).toBeTruthy();
    expect(screen.getByRole("header", { name: /Step 3\. sheet size\. Choose one/i })).toBeTruthy();

    // Unpriced materials are not offered.
    expect(screen.queryByLabelText("Glossy paper, Sticker")).toBeNull();
    expect(screen.queryByLabelText("Clear, Sticker")).toBeNull();

    // Pick A3 -> limits Sticker to Vinyl and Option to Die cut.
    await fireEvent.press(screen.getByLabelText("A3, Sheet size"));
    expect(screen.getByLabelText("Vinyl, Sticker")).toBeTruthy();
    expect(screen.queryByLabelText("Matte paper, Sticker")).toBeNull();
    expect(screen.getByLabelText("Die cut, Option")).toBeTruthy();
    expect(screen.queryByLabelText("Kiss cut, Option")).toBeNull();

    await fireEvent.press(screen.getByLabelText("Vinyl, Sticker"));
    await fireEvent.press(screen.getByLabelText("Die cut, Option"));

    await waitFor(() =>
      expect(api.catalogQuote).toHaveBeenCalledWith(
        expect.objectContaining({
          catalogItemId: STICKERS_EXTRA.id,
          optionIds: ["sco_st_3"],
          quantity: 1,
        }),
      ),
    );
    await waitFor(() =>
      expect(within(screen.getByTestId("listing-printing")).getByText("₱132.00")).toBeTruthy(),
    );
  });

  it("renders a legacy listing and an older server response completely unchanged", async () => {
    mockParams = { itemId: LEGACY_FLYERS.id };
    rememberListing(LEGACY_FLYERS);

    await renderInSafeArea(<ListingScreen />);
    await screen.findByText("Add to my order");

    expect(within(screen.getByTestId("listing-unit-price")).getByText("per pack of 100")).toBeTruthy();
    expect(screen.getByText("Prints in 2 working days")).toBeTruthy();
    expect(screen.getByText("This shop takes orders of 2 and up.")).toBeTruthy();
    expect(screen.getByRole("header", { name: /Step 1\. size\. Choose one/i })).toBeTruthy();
    expect(screen.getByLabelText("A5, Size")).toBeTruthy();
    expect(screen.getByLabelText("A4, Size")).toBeTruthy();
    expect(screen.queryByText(/min \d+/)).toBeNull();

    await cleanup();
    clearListingCache();
    useListingDraft.getState().clear();
    mockParams = { itemId: OLD_SERVER_LISTING.id };
    rememberListing(OLD_SERVER_LISTING);

    await renderInSafeArea(<ListingScreen />);
    await screen.findByText("Add to my order");
    await act(async () => {});

    expect(screen.getByText("each")).toBeTruthy();
    expect(screen.getByText("Prints in 2 working days")).toBeTruthy();
    expect(screen.getAllByText("₱440.00").length).toBeGreaterThanOrEqual(2);
    expect(screen.queryByText(/min \d+/)).toBeNull();
  });

  it("restores chosen axes when reopening a cart line, pairs cleanly with an add-on, and supports a long 20-row table", async () => {
    const withAddon = {
      ...FLYERS_PARTIAL,
      optionGroups: [
        ...FLYERS_PARTIAL.optionGroups,
        {
          id: "grp_addon",
          name: "Extras",
          kind: "addon" as const,
          helpText: null,
          required: false,
          selectionMode: "single" as const,
          sortOrder: 1,
          version: 1,
          options: [
            {
              id: "opt_lam",
              label: "Lamination",
              priceModifierMinor: 2000,
              clientPriceModifierMinor: 2200,
              specBinding: null,
              sortOrder: 0,
            },
          ],
        },
      ],
    };
    mockParams = { itemId: withAddon.id, lineId: "cline_edit" };
    rememberListing(withAddon);
    useCart.setState({
      cartId: "cart_1",
      hydrated: true,
      cart: {
        id: "cart_1",
        state: "draft",
        version: 1,
        serviceLevel: "standard",
        scheduledFor: null,
        fulfillmentMode: "pickup",
        defaultDropoff: null,
        checkedOutOrderId: null,
        createdAt: "",
        updatedAt: "",
        lines: [
          {
            id: "cline_edit",
            supplierId: "supplier",
            catalogItemId: withAddon.id,
            quantity: 1,
            optionIds: ["sco_3", "opt_lam"],
            measurement: null,
            structuredSpec: {},
            artworkFileId: "art",
            mockupFileId: null,
            dropoff: null,
            sortOrder: 0,
            listing: withAddon,
            lineSubtotalMinor: 67000,
            clientLineSubtotalMinor: 73700,
          },
        ],
      },
    });
    api.catalogQuote.mockResolvedValue({
      catalogItemId: withAddon.id,
      version: 1,
      serviceVersion: 1,
      quantity: 1,
      clientUnitRateMinor: 73700,
      clientLineSubtotalMinor: 73700,
      billableMilliUnits: 1000,
      minimumMeasurementApplied: false,
    });

    await renderInSafeArea(<ListingScreen />);
    await screen.findByText("Save this change");

    expect(screen.getByLabelText("A5, Size").props.accessibilityState.checked).toBe(true);
    expect(screen.getByLabelText("Two sides, Option").props.accessibilityState.checked).toBe(true);
    expect(screen.getByLabelText("Lamination, Extras").props.accessibilityState.checked).toBe(true);
    expect(screen.getByText("+₱22.00 per pack of 100")).toBeTruthy();

    await cleanup();
    clearListingCache();
    useListingDraft.getState().clear();
    useCart.getState().reset();

    // Long 20-row table renders inside the scrollable sheet and quotes the 20th row.
    const rows = Array.from({ length: 20 }, (_, i) => ({
      key: `row_${i + 1}`,
      label: `Format ${i + 1}`,
      hint: null,
      shopName: null,
    }));
    const longItem = {
      ...FLYERS_PARTIAL,
      id: "sci_long_table",
      table: {
        ...FLYERS_PARTIAL.table!,
        rows,
        columns: [{ key: "one_side", label: "One side", hint: null }],
      },
      optionGroups: [
        {
          ...FLYERS_PARTIAL.optionGroups[0],
          id: "sci_long_table_variants",
          options: rows.map((r, i) => ({
            id: `sco_long_${i + 1}`,
            label: `${r.label} / One side`,
            priceModifierMinor: i * 1000,
            clientPriceModifierMinor: i * 1100,
            priceMultiplierBps: null,
            specBinding: {
              fieldCode: "add_products_box",
              value: `${r.key}.one_side`,
              axes: { row: r.key, column: "one_side" },
            },
            sortOrder: i,
          })),
        },
      ],
    };
    mockParams = { itemId: longItem.id };
    rememberListing(longItem);
    api.catalogQuote.mockResolvedValue({
      catalogItemId: longItem.id,
      version: 1,
      serviceVersion: 1,
      quantity: 1,
      clientUnitRateMinor: 53900,
      clientLineSubtotalMinor: 53900,
      billableMilliUnits: 1000,
      minimumMeasurementApplied: false,
    });

    await renderInSafeArea(<ListingScreen />);
    await screen.findByText("Add to my order");

    await fireEvent.press(screen.getByLabelText("Format 20, Size"));
    await fireEvent.press(screen.getByLabelText("One side, Option"));
    await waitFor(() =>
      expect(api.catalogQuote).toHaveBeenCalledWith(
        expect.objectContaining({ catalogItemId: longItem.id, optionIds: ["sco_long_20"], quantity: 1 }),
      ),
    );
  });

  it.each([
    {
      label: "₱1,500 base / ₱3,000 box (45%/25% bracket)",
      id: "sci_bracket_3000",
      basePriceMinor: 150000,
      clientBasePriceMinor: 217500,
      chosenBoxPriceMinor: 300000,
      clientModifierMinor: 217500,
      wrongSumText: "₱4,350.00",
      serverQuoteMinor: 415000,
      serverQuoteText: "₱4,150.00",
    },
    {
      label: "₱500 base / ₱2,500 box (45%/25% bracket)",
      id: "sci_bracket_2500",
      basePriceMinor: 50000,
      clientBasePriceMinor: 72500,
      chosenBoxPriceMinor: 250000,
      clientModifierMinor: 290000,
      wrongSumText: "₱3,625.00",
      serverQuoteMinor: 352500,
      serverQuoteText: "₱3,525.00",
    },
    {
      label: "₱300 base / ₱900 box (within 45% bracket)",
      id: "sci_bracket_900",
      basePriceMinor: 30000,
      clientBasePriceMinor: 43500,
      chosenBoxPriceMinor: 90000,
      clientModifierMinor: 87000,
      wrongSumText: null,
      serverQuoteMinor: 130500,
      serverQuoteText: "₱1,305.00",
    },
  ])(
    "shows no client-computed price on row/column choices and uses only the server bracket-fee quote: $label",
    async ({
      id,
      basePriceMinor,
      clientBasePriceMinor,
      chosenBoxPriceMinor,
      clientModifierMinor,
      wrongSumText,
      serverQuoteMinor,
      serverQuoteText,
    }) => {
      const item = bracketFeeListing({
        id,
        basePriceMinor,
        clientBasePriceMinor,
        chosenBoxPriceMinor,
        clientModifierMinor,
      });
      mockParams = { itemId: item.id };
      rememberListing(item);
      let resolveQuote!: (quote: unknown) => void;
      api.catalogQuote.mockImplementation(
        () =>
          new Promise((resolve) => {
            resolveQuote = resolve;
          }),
      );

      await renderInSafeArea(<ListingScreen />);
      await screen.findByText("Add to my order");

      // B1: zero peso figures inside the row or column choice cards.
      expect(within(screen.getByTestId("table-axis-row")).queryByText(/₱/)).toBeNull();
      expect(within(screen.getByTestId("table-axis-column")).queryByText(/₱/)).toBeNull();
      if (wrongSumText) expect(screen.queryByText(wrongSumText)).toBeNull();

      await fireEvent.press(screen.getByLabelText("Sport shirt, Shirt"));
      await fireEvent.press(screen.getByLabelText("Front + back, Option"));

      // While waiting on the server quote, never flash base + modifier (₱4,350 / ₱3,625).
      if (wrongSumText) expect(screen.queryByText(wrongSumText)).toBeNull();

      await waitFor(() =>
        expect(api.catalogQuote).toHaveBeenCalledWith(
          expect.objectContaining({
            catalogItemId: item.id,
            optionIds: [`${id}_chosen`],
            quantity: 1,
          }),
        ),
      );

      await act(async () => {
        resolveQuote({
          catalogItemId: item.id,
          version: 1,
          serviceVersion: 1,
          quantity: 1,
          clientUnitRateMinor: serverQuoteMinor,
          clientLineSubtotalMinor: serverQuoteMinor,
          billableMilliUnits: 1000,
          minimumMeasurementApplied: false,
        });
      });

      // Header and commit bar both show the server's bracket-fee quote, never the client sum.
      await waitFor(() =>
        expect(within(screen.getByTestId("listing-printing")).getByText(serverQuoteText)).toBeTruthy(),
      );
      expect(screen.getAllByText(serverQuoteText)).toHaveLength(2);
      if (wrongSumText) expect(screen.queryByText(wrongSumText)).toBeNull();
    },
  );

  it("shows no peso figures on extra-axis choices and falls back to the flat picker if rowHeader is missing", async () => {
    mockParams = { itemId: STICKERS_EXTRA.id };
    rememberListing(STICKERS_EXTRA);

    await renderInSafeArea(<ListingScreen />);
    await screen.findByText("Add to my order");

    expect(within(screen.getByTestId("table-axis-row")).queryByText(/₱/)).toBeNull();
    expect(within(screen.getByTestId("table-axis-column")).queryByText(/₱/)).toBeNull();
    expect(within(screen.getByTestId("table-axis-extra")).queryByText(/₱/)).toBeNull();

    await cleanup();
    clearListingCache();
    useListingDraft.getState().clear();

    const brokenHeader = {
      ...FLYERS_PARTIAL,
      id: "sci_missing_row_header",
      table: { ...FLYERS_PARTIAL.table!, rowHeader: null as unknown as string },
    };
    mockParams = { itemId: brokenHeader.id };
    rememberListing(brokenHeader);

    await renderInSafeArea(<ListingScreen />);
    await screen.findByText("Add to my order");

    // Falls back safely to the flat OptionGroupPicker instead of throwing.
    expect(screen.getByLabelText("A6 / One side, Option")).toBeTruthy();
    expect(screen.queryByTestId("table-axis-row")).toBeNull();
  });
});
