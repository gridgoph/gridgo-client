import { act, cleanup, fireEvent, render, screen } from "@testing-library/react-native";
import { withQuote, type QuoteOptions } from "@/test/cartQuote";
import type { ReactElement } from "react";
import { SafeAreaProvider } from "react-native-safe-area-context";

import CheckoutScreen from "@/app/checkout";
import type { Cart, CartLineRecord, PlatformSettings } from "@/lib/api";
import { invoiceNote } from "@/lib/checkout";
import { expectNoServiceFee } from "@/test/serviceFeeSwitch";
import { useCart } from "@/store/cart";
import { useCheckoutPayment } from "@/store/checkoutPayment";

const mockPush = jest.fn();
const mockReplace = jest.fn();
const mockNavigate = jest.fn();
const mockDismissTo = jest.fn();

jest.mock("expo-router", () => ({
  useRouter: () => ({
    push: mockPush,
    replace: mockReplace,
    navigate: mockNavigate,
    back: jest.fn(),
    // Checkout sits above the tab shell, so going Home pops to it.
    canDismiss: () => true,
    dismissTo: mockDismissTo,
  }),
  useFocusEffect: (effect: () => void) => {
    // Required inside the factory: jest.mock is hoisted above imports.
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
    checkBigOrder: jest.fn(),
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

const SETTINGS: PlatformSettings = {
  issueWindowHours: 24,
  serviceFeeRateBps: 1000,
  deliveryFeeBands: [
    { maxDistanceMeters: 4999, feeMinor: 2500 },
    { maxDistanceMeters: 10000, feeMinor: 5000 },
    { maxDistanceMeters: null, feeMinor: 7500 },
  ],
};

const SHOP = {
  supplierId: "user_lovis",
  shopName: "Lovis Printshop",
  shop: { lat: 7.0731, lng: 125.6128, label: "Bajada, Davao City" },
  media: [],
  categories: ["marketing_collateral"],
  services: [],
};

function listing() {
  return {
    id: "sci_flyers",
    supplierId: "user_lovis",
    supplierServiceId: "svc",
    categoryCode: "marketing_collateral",
    subcategoryCode: "flyers",
    name: "Flyers",
    description: null,
    basePriceMinor: 2500,
    fromPriceMinor: 2500,
    effectivePriceMinor: 4000,
    pricingUnit: "per_package" as const,
    packageQty: 100,
    measurementKind: "none" as const,
    measureUnit: null,
    minimumWidthMilli: null,
    minimumHeightMilli: null,
    minimumLengthMilli: null,
    minimumOrderQuantity: null,
    priceTiers: [],
    speedTiers: [],
    pricingBasis: "per_unit",
    turnaroundMode: "override" as const,
    turnaroundHours: 48,
    rush: null,
    acceptedFormats: [],
    photos: [],
    prepSteps: [],
    optionGroups: [
      {
        id: "g_size",
        name: "Size",
        kind: "spec" as const,
        helpText: null,
        required: true,
        selectionMode: "single" as const,
        sortOrder: 0,
        version: 1,
        options: [
          { id: "o_a4", label: "A4", priceModifierMinor: 1500, specBinding: null, sortOrder: 0 },
        ],
      },
    ],
    version: 1,
    serviceVersion: 1,
  };
}

function line(overrides: Partial<CartLineRecord> = {}): CartLineRecord {
  return {
    id: "cline_1",
    supplierId: "user_lovis",
    catalogItemId: "sci_flyers",
    quantity: 1,
    optionIds: ["o_a4"],
    measurement: null,
    structuredSpec: { size: "A4" },
    artworkFileId: "file_art",
    mockupFileId: null,
    dropoff: null,
    sortOrder: 0,
    listing: listing(),
    lineSubtotalMinor: 4000,
    ...overrides,
  };
}

function cart(overrides: Partial<Cart> = {}, quote: QuoteOptions = {}): Cart {
  return withQuote({
    id: "cart_1",
    state: "draft",
    version: 1,
    serviceLevel: "standard",
    scheduledFor: null,
    fulfillmentMode: "delivery",
    defaultDropoff: { lat: 7.076, lng: 125.615, label: "12 Quimpo Blvd, Talomo" },
    lines: [line()],
    checkedOutOrderId: null,
    createdAt: "2026-08-24T00:00:00.000Z",
    updatedAt: "2026-08-24T00:00:00.000Z",
    ...overrides,
  }, quote);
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

afterEach(async () => {
  await cleanup();
});

beforeEach(() => {
  mockPush.mockClear();
  mockReplace.mockClear();
  mockNavigate.mockClear();
  useCheckoutPayment.getState().reset();
  api.getSettings.mockResolvedValue(SETTINGS);
  api.getCart.mockResolvedValue(cart());
  api.getCatalogShop.mockResolvedValue(SHOP);
  api.listAddresses.mockResolvedValue([]);
  api.setCartDropoffs.mockResolvedValue(cart());
  useCart.setState({
    cartId: "cart_1",
    cart: cart(),
    loading: false,
    busy: false,
    error: null,
    hydrated: true,
  });
});

describe("CheckoutScreen", () => {
  it("shows each line's projected ready date, not its press time or requested schedule", async () => {
    const projected = cart({
      scheduledFor: "2026-09-30T06:00:00.000Z",
      lines: [line({ promiseBy: "2026-09-26T06:00:00.000Z" })],
    });
    api.getCart.mockResolvedValue(projected);
    useCart.setState({ cart: projected });
    await renderInSafeArea(<CheckoutScreen />);

    expect(await screen.findByText("Ready by Sat, Sep 26, 2026 · 2:00 PM")).toBeTruthy();
    expect(screen.getByLabelText(/Includes artwork review, jobs ahead and opening hours/)).toBeTruthy();
  });

  it("says when GRIDGO reviews the artwork when the order is placed out of hours", async () => {
    const afterHours = cart({
      checkoutNotice: {
        code: "outside_operating_hours",
        timeZone: "Asia/Manila",
        isOpenNow: false,
        reviewDelayed: false,
        artworkReviewMinutes: 60,
        // Saturday 8:00 AM in Davao, and GRIDGO's estimate counting it.
        scheduledReviewAt: "2026-09-26T00:00:00.000Z",
        reviewCompletesAt: "2026-09-26T01:00:00.000Z",
        readyBy: "2026-09-30T06:00:00.000Z",
      },
    });
    api.getCart.mockResolvedValue(afterHours);
    useCart.setState({ cart: afterHours });
    await renderInSafeArea(<CheckoutScreen />);

    expect(await screen.findByText("You can order while we’re closed.")).toBeTruthy();
    expect(screen.getByText("Ready by, estimated")).toBeTruthy();
    expect(screen.getByText("Wed, Sep 30, 2026 · 2:00 PM")).toBeTruthy();
    // Being closed never holds the order back.
    expect(screen.getByTestId("review-schedule").props.accessibilityState.expanded).toBe(false);
  });

  it("draws no review notice while GRIDGO is open", async () => {
    await renderInSafeArea(<CheckoutScreen />);

    expect(await screen.findByText("Your order")).toBeTruthy();
    expect(screen.queryByTestId("review-schedule")).toBeNull();
  });

  it("groups the order as GRIDGO's print run, not a shop's", async () => {
    await renderInSafeArea(<CheckoutScreen />);

    expect(await screen.findByText("Your order")).toBeTruthy();
    expect(screen.getByText("Flyers")).toBeTruthy();
    expect(screen.getByText("A4")).toBeTruthy();

    // Delivery comes from GRIDGO's quote: no shop board is read for its pin,
    // and no shop name reaches the sheet.
    expect(api.getCatalogShop).not.toHaveBeenCalled();
    expect(screen.queryByText(/Lovis/i)).toBeNull();
    expect(screen.queryByLabelText(/Lovis/i)).toBeNull();
    expect(screen.queryByText(/Bajada/i)).toBeNull();
    expect(screen.getByLabelText("Add more from this shop")).toBeTruthy();
  });

  it("shows GRIDGO printing, delivery and total without adding the fee twice", async () => {
    await renderInSafeArea(<CheckoutScreen />);
    await screen.findByText("Your order");
    await screen.findByText("Service fee");

    // ₱40 shop + live 10% = ₱44 GRIDGO printing + the under-5km delivery band.
    expect(screen.getByText("Printing")).toBeTruthy();
    expect(screen.getAllByText("₱44.00").length).toBeGreaterThan(0);
    expect(screen.queryByText("₱40.00")).toBeNull();
    expect(screen.queryByText("₱4.00")).toBeNull();
    expect(screen.getByText("₱25.00")).toBeTruthy();
    expect(screen.getAllByText("₱69.00")).toHaveLength(2);

    expect(screen.getByText("Included")).toBeTruthy();
    // No rate: GRIDGO sends the basket no rule a client can read, and the
    // live setting is a legacy flat rate that does not price a new basket.
    expect(screen.queryByText(/Service fee ·/)).toBeNull();
    await fireEvent.press(await screen.findByLabelText("Service fee, Included"));
    expect(
      screen.getByText("The fee directly goes into improving app operations and customer care."),
    ).toBeTruthy();
  });

  it("hides the service fee row when Operations has turned it off", async () => {
    // Paid in full, as new orders are, so no payment share is drawn as a
    // percentage either: every % left on the sheet would be the fee's.
    api.getSettings.mockResolvedValue({
      ...SETTINGS,
      downpaymentPercent: 100,
      serviceFeeVisibleToClient: false,
    });
    // The basket's own quote carries the plan, as GRIDGO answers it.
    const inFull = cart({}, { downpaymentPercent: 100 });
    api.getCart.mockResolvedValue(inFull);
    useCart.setState({ cart: inFull });
    await renderInSafeArea(<CheckoutScreen />);
    await screen.findByText("Your order");
    expect((await screen.findAllByText("₱44.00")).length).toBeGreaterThan(0);

    expect(screen.queryByText(/Service fee/)).toBeNull();
    expect(screen.queryByText("View more")).toBeNull();
    expectNoServiceFee(screen);
    // The receipt note stops naming the fee too.
    expect(screen.getByText(invoiceNote(false))).toBeTruthy();
    // Printing ₱44 (fee inside) + Delivery ₱25 = Total ₱69, as when shown.
    expect(screen.getAllByText("₱44.00").length).toBeGreaterThan(0);
    expect(screen.getByText("₱25.00")).toBeTruthy();
    // The total, and the whole of it asked for up front.
    expect(screen.getAllByText("₱69.00").length).toBeGreaterThanOrEqual(2);
  });

  it("shows GRIDGO amounts on each print run and a GRIDGO printing total", async () => {
    const two = cart({
      lines: [
        line({ id: "a", lineSubtotalMinor: 4000 }),
        line({
          id: "b",
          supplierId: "other",
          catalogItemId: "sci_cards",
          listing: { ...listing(), id: "sci_cards", name: "Cards" },
          lineSubtotalMinor: 2000,
        }),
      ],
    });
    api.getCart.mockResolvedValue(two);
    useCart.setState({ cart: two });
    await renderInSafeArea(<CheckoutScreen />);
    await screen.findByText("PRINT RUN 1 OF 2");
    await screen.findByText("Service fee");

    expect(screen.getByText("Flyers")).toBeTruthy();
    expect(screen.getByText("Cards")).toBeTruthy();
    expect(screen.getAllByText("₱44.00").length).toBeGreaterThan(0);
    expect(screen.getAllByText("₱22.00").length).toBeGreaterThan(0);
    expect(screen.getByText("₱66.00")).toBeTruthy();
    expect(screen.queryByText("₱40.00")).toBeNull();
    expect(screen.queryByText("₱20.00")).toBeNull();
    expect(screen.queryByText("₱6.00")).toBeNull();
  });

  it("says why a line GRIDGO has not priced yet", async () => {
    const unpriced = cart({
      lines: [line({ lineSubtotalMinor: null, clientLineSubtotalMinor: null })],
    });
    api.getCart.mockResolvedValue(unpriced);
    useCart.setState({ cart: unpriced });
    await renderInSafeArea(<CheckoutScreen />);
    await screen.findByText("Your order");

    expect(screen.getByText(/No price for this pick/)).toBeTruthy();
  });

  it("splits the payment 75/25 rather than asking for all of it", async () => {
    await renderInSafeArea(<CheckoutScreen />);
    await screen.findByText("Your order");

    expect(screen.getByText("Send now (75%)")).toBeTruthy();
    expect(screen.getByText("Before delivery (25%)")).toBeTruthy();
    expect(screen.getByText("₱51.75")).toBeTruthy();
    expect(screen.getByText("₱17.25")).toBeTruthy();
  });

  it("offers QR Ph and nothing else", async () => {
    await renderInSafeArea(<CheckoutScreen />);
    await screen.findByText("Your order");

    expect(screen.getByText("QR Ph")).toBeTruthy();
    expect(screen.getByText("Show payment QR")).toBeTruthy();
    // Both are retired server-side, so neither is a control a client can pick.
    // The notice deliberately *says* there is no cash on delivery — that is the
    // constraint stated before someone hits it, not an option being offered.
    // ("About paying by QR. … No cash on delivery." is the rule, not an option.)
    expect(screen.queryByLabelText(/^cash on delivery/i)).toBeNull();
    expect(screen.queryByRole("radio", { name: /cash on delivery/i })).toBeNull();
    expect(screen.queryByLabelText(/pilot credit/i)).toBeNull();
    expect(screen.queryByText(/pilot credit/i)).toBeNull();
    // Said on the folded "About paying by QR", so it is read without opening it.
    expect(screen.getByText(/No cash on delivery/)).toBeTruthy();
  });

  it("gives one payment instruction, with the wallet notes folded", async () => {
    await renderInSafeArea(<CheckoutScreen />);
    await screen.findByText("Your order");

    expect(screen.getByText(/Scan the QR and pay the amount shown/)).toBeTruthy();
    expect(screen.getByLabelText(/^About paying by QR\./).props.accessibilityState).toEqual({
      expanded: false,
    });
    // The policy paragraphs no longer repeat over the evidence fields.
    expect(screen.queryByText(/GRIDGO takes payment by QR only/)).toBeNull();
    expect(screen.queryByText(/You send 75% now/)).toBeNull();
    // The amount and the evidence fields are all still there.
    expect(screen.getByText("Send now (75%)")).toBeTruthy();
    expect(screen.getByLabelText("Payment reference")).toBeTruthy();
  });

  it("does not re-ask when the job is wanted", async () => {
    await renderInSafeArea(<CheckoutScreen />);
    await screen.findByText("Your order");

    expect(screen.queryByText("WHEN YOU WANT IT")).toBeNull();
    expect(screen.queryByLabelText("Standard")).toBeNull();
    expect(screen.queryByLabelText("Scheduled")).toBeNull();
    expect(screen.queryByLabelText("Express")).toBeNull();
    expect(screen.queryByText("Express")).toBeNull();
  });

  it("offers a visible delete action alongside swipe", async () => {
    await renderInSafeArea(<CheckoutScreen />);
    await screen.findByText("Your order");

    expect(screen.getByLabelText("Delete Flyers")).toBeTruthy();
  });

  it("asks for the receipt and the reference before it will place anything", async () => {
    await renderInSafeArea(<CheckoutScreen />);
    await screen.findByText("Your order");

    expect(screen.getByLabelText("Add screenshot")).toBeTruthy();
    expect(screen.getByLabelText("Payment reference")).toBeTruthy();

    const button = screen.getByLabelText("Review total");
    expect(button.props.accessibilityState.disabled).toBe(false);
    expect(screen.getByLabelText("Show the GRIDGO QR to scan")).toBeTruthy();

    await fireEvent.press(button);
    await fireEvent.press(screen.getByLabelText("Go to payment"));
    expect(screen.getByLabelText("Review total")).toBeTruthy();
    expect(api.checkoutCart).not.toHaveBeenCalled();
    expect(screen.queryByText("Add the screenshot of your QR payment.")).toBeNull();
  });

  it("names the item still waiting for artwork", async () => {
    const withoutArt = cart({ lines: [line({ artworkFileId: null }), line({ id: "cline_2" })] });
    api.getCart.mockResolvedValue(withoutArt);
    useCart.setState({ cart: withoutArt });
    await renderInSafeArea(<CheckoutScreen />);
    await screen.findByText("Your order");

    expect(screen.getByLabelText("Step 3 of 4: Artwork, needs attention.")).toBeTruthy();
    expect(screen.queryByLabelText("Place this order")).toBeNull();
    expect(screen.getByText("Attach artwork to Flyers before you place this.")).toBeTruthy();
    await fireEvent.press(screen.getByLabelText("Add artwork for Flyers"));
    expect(mockPush).toHaveBeenCalledWith({ pathname: "/request/artwork", params: { lineId: "cline_1" } });
    expect(api.checkoutCart).not.toHaveBeenCalled();
  });

  it("withholds the total until GRIDGO knows where the job is going", async () => {
    const noAddress = cart({ defaultDropoff: null }, { legs: [null] });
    api.getCart.mockResolvedValue(noAddress);
    useCart.setState({ cart: noAddress });
    await renderInSafeArea(<CheckoutScreen />);
    await screen.findByText("Your order");

    // Invoice and pinned commit bar withhold the same total.
    expect(screen.getAllByText("Not yet")).toHaveLength(2);
    expect(screen.getByText("Set with your address")).toBeTruthy();
  });

  it("still shows the GCash plate when the 75% cannot be totalled yet", async () => {
    const noAddress = cart({ defaultDropoff: null }, { legs: [null] });
    api.getCart.mockResolvedValue(noAddress);
    useCart.setState({ cart: noAddress });
    await renderInSafeArea(<CheckoutScreen />);
    await screen.findByText("Your order");

    await fireEvent.press(screen.getByLabelText("Show the GRIDGO QR to scan"));

    const image = await screen.findByLabelText("GRIDGO's QR Ph code");
    expect(image).toBeTruthy();
    expect(screen.getByText("Scan to send 75%")).toBeTruthy();
    expect(screen.getAllByText("Not yet").length).toBeGreaterThan(0);
  });

  it("keeps the order when the client goes Home", async () => {
    await renderInSafeArea(<CheckoutScreen />);
    await screen.findByText("Your order");

    await fireEvent.press(screen.getByLabelText("Go to Home and keep this order"));

    expect(mockDismissTo).toHaveBeenCalledWith("/(tabs)/home");
    expect(mockReplace).not.toHaveBeenCalledWith("/(tabs)/home");
    // The basket is GRIDGO's, and leaving does not spend it.
    expect(useCart.getState().cartId).toBe("cart_1");
  });

  it("says how delivery is priced without giving away where it is printed", async () => {
    await renderInSafeArea(<CheckoutScreen />);
    await screen.findByText("Your order");

    expect(
      screen.getByText(
        "Delivery is charged by the distance from where it is printed to your address.",
      ),
    ).toBeTruthy();
    expect(screen.queryByText(/Bajada/i)).toBeNull();
  });

  it("collects at GRIDGO Office, never at the press that printed it", async () => {
    const collecting = cart({ fulfillmentMode: "pickup" });
    api.getCart.mockResolvedValue(collecting);
    useCart.setState({ cartId: "cart_1", cart: collecting, loading: false, busy: false, error: null });
    await renderInSafeArea(<CheckoutScreen />);
    await screen.findByText("Your order");
    await screen.findByText("Service fee");

    expect(screen.getByText("GRIDGO Office")).toBeTruthy();
    expect(screen.getByText("Poblacion District, Davao City")).toBeTruthy();
    expect(screen.getByText("7.092287, 125.616511")).toBeTruthy();
    expect(
      screen.getByText(/GRIDGO's rider brings your finished job to the office/),
    ).toBeTruthy();
    expect(screen.getByLabelText("Open GRIDGO Office in Maps")).toBeTruthy();
    expect(screen.getByText("You collect at GRIDGO Office. No delivery charge.")).toBeTruthy();
    expect(screen.getByText("None — you collect")).toBeTruthy();
    expect(screen.getAllByText("₱44.00").length).toBeGreaterThan(0);
    expect(screen.queryByText("₱40.00")).toBeNull();
    expect(screen.queryByText("₱4.00")).toBeNull();

    // One collect-at point, whoever printed it, and never a shop counter.
    expect(screen.queryByText(/Lovis/i)).toBeNull();
    expect(screen.queryByText(/Bajada/i)).toBeNull();
    expect(screen.queryByText(/collect from this counter/i)).toBeNull();
  });

  it("shows where the client is in the run", async () => {
    await renderInSafeArea(<CheckoutScreen />);
    await screen.findByText("Your order");

    expect(screen.getByLabelText("Step 4 of 4: Review & pay, where you are now.")).toBeTruthy();
    expect(screen.getByLabelText("Step 3 of 4: Artwork, done. Go back to it.")).toBeTruthy();
  });

  it("opens the QR to scan, rather than only naming the method", async () => {
    await renderInSafeArea(<CheckoutScreen />);
    await screen.findByText("Your order");

    expect(screen.queryByLabelText("GRIDGO's QR Ph code")).toBeNull();

    await fireEvent.press(screen.getByLabelText("Show the GRIDGO QR to scan"));

    expect(await screen.findByLabelText("GRIDGO's QR Ph code")).toBeTruthy();
    expect(screen.getByText("Scan to send 75%")).toBeTruthy();
    // The 75% of ₱69.00, over the code it is being sent with.
    expect(screen.getAllByText("₱51.75").length).toBeGreaterThan(0);
    // The parts Operations matches by hand stay out on the sheet behind.
    expect(screen.getAllByLabelText("Add screenshot")).toHaveLength(1);
    expect(screen.queryByLabelText("Add receipt")).toBeNull();
    expect(screen.getByLabelText("Review total")).toBeTruthy();
    expect(screen.getByLabelText("Payment reference")).toBeTruthy();
  });

  it("prefers the uploaded payment QR from settings over the bundled plate", async () => {
    api.getSettings.mockResolvedValue({
      ...SETTINGS,
      paymentQr: { method: "qr_manual", caption: "QR Ph", imageUrl: "/public/payment-qr?v=file_live" },
    } as PlatformSettings);
    await renderInSafeArea(<CheckoutScreen />);
    await screen.findByText("Your order");

    await fireEvent.press(screen.getByLabelText("Show the GRIDGO QR to scan"));

    const image = await screen.findByLabelText("GRIDGO's QR Ph code");
    expect(image.props.source?.uri).toEqual(expect.stringContaining("/public/payment-qr?v=file_live"));
  });

  it("invites a first order rather than showing an empty sheet", async () => {
    api.getCart.mockResolvedValue(cart({ lines: [] }));
    useCart.setState({ cart: cart({ lines: [] }), loading: false, hydrated: true });
    await renderInSafeArea(<CheckoutScreen />);

    expect(await screen.findByRole("header", { name: "Your bag is empty" })).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Browse products" }));
    expect(mockReplace).toHaveBeenCalledWith("/request/category");
  });

  it("lets an empty basket leave for Home", async () => {
    api.getCart.mockResolvedValue(cart({ lines: [] }));
    useCart.setState({ cart: cart({ lines: [] }), loading: false, hydrated: true });
    await renderInSafeArea(<CheckoutScreen />);

    await fireEvent.press(await screen.findByRole("button", { name: "Go to Home" }));
    expect(mockDismissTo).toHaveBeenCalledWith("/(tabs)/home");
    expect(mockReplace).not.toHaveBeenCalledWith("/(tabs)/home");
  });

  it("retries a failed read of the saved order without inviting a new one", async () => {
    api.getCart.mockRejectedValueOnce(new Error("Network request failed"));
    useCart.setState({ cart: null });
    await renderInSafeArea(<CheckoutScreen />);

    const retry = await screen.findByRole("button", { name: "Try again" });
    expect(screen.queryByText("Your bag is empty")).toBeNull();
    expect(screen.queryByText("Browse products")).toBeNull();
    expect(useCart.getState().cartId).toBe("cart_1");

    await fireEvent.press(retry);
    expect(await screen.findByText("Your order")).toBeTruthy();
    expect(api.getCart).toHaveBeenLastCalledWith("cart_1");
    expect(screen.queryByText("Try again")).toBeNull();
  });

  it("does not paint the Pay sheet while an empty basket is still loading", async () => {
    api.getCart.mockReturnValue(new Promise(() => {}));
    useCart.setState({
      cartId: "cart_1",
      cart: null,
      loading: true,
      hydrated: true,
    });
    await renderInSafeArea(<CheckoutScreen />);

    expect(screen.getByText("Loading your order…")).toBeTruthy();
    expect(screen.queryByText("Delivery or pickup")).toBeNull();
    expect(screen.queryByText("Your bag is empty")).toBeNull();
  });

  it("keeps the sheet up when a line only has the compact listing add returned", async () => {
    // POST /me/carts/:id/lines returns a stub without photos. Reading
    // listing.photos[0] threw and the screen popped the moment the cart opened.
    const compact = cart({
      lines: [
        line({
          listing: {
            id: "sci_flyers",
            name: "Flyers",
            supplierId: "user_lovis",
            fromPriceMinor: 2500,
            effectivePriceMinor: 4000,
            selectedOptions: [{ id: "o_a4", label: "A4" }],
          } as never,
        }),
      ],
    });
    api.getCart.mockResolvedValue(compact);
    useCart.setState({ cartId: "cart_1", cart: compact, loading: false, hydrated: true });
    await renderInSafeArea(<CheckoutScreen />);

    expect(await screen.findByText("Your order")).toBeTruthy();
    expect(screen.getByText("Flyers")).toBeTruthy();
    expect(screen.getByText("A4")).toBeTruthy();
    expect(screen.getByText("Delivery or pickup")).toBeTruthy();
  });

  it("keeps Home in the footer and leaves Multi-drop unpressable", async () => {
    await renderInSafeArea(<CheckoutScreen />);
    await screen.findByText("Your order");

    expect(screen.getByLabelText("Go to Home and keep this order")).toBeTruthy();
    expect(screen.queryByText("Leaving keeps everything here — it is waiting when you come back.")).toBeNull();
    expect(screen.getByLabelText("Multi-drop").props.accessibilityState.disabled).toBe(true);
    expect(screen.getByText("Multi-drop is not offered yet.")).toBeTruthy();
  });

  it("fills delivery from the saved Home address when the basket has none", async () => {
    const noAddress = cart({ defaultDropoff: null }, { legs: [null] });
    const withHome = cart({
      defaultDropoff: { lat: 7.07, lng: 125.61, label: "Home" },
    });
    api.getCart.mockResolvedValue(noAddress);
    api.listAddresses.mockResolvedValue([
      {
        id: "addr_home",
        label: "Home",
        addressLine: "Home",
        point: { lat: 7.07, lng: 125.61, label: "Home" },
        isDefault: true,
        version: 1,
        createdAt: "2026-09-08T00:00:00.000Z",
        updatedAt: "2026-09-08T00:00:00.000Z",
      },
    ]);
    api.setCartDropoffs.mockResolvedValue(withHome);
    useCart.setState({ cart: noAddress });
    await renderInSafeArea(<CheckoutScreen />);
    await screen.findByText("Your order");

    await screen.findByText("Home");
    expect(api.setCartDropoffs).toHaveBeenCalledWith("cart_1", {
      defaultDropoff: { lat: 7.07, lng: 125.61, label: "Home" },
    });
  });

  it("keeps the screenshot and reference after checkout remounts", async () => {
    const { EMPTY_PROOF } = jest.requireActual("@/store/checkoutPayment") as typeof import("@/store/checkoutPayment");
    useCheckoutPayment.setState({
      cartId: "cart_1",
      proof: {
        ...EMPTY_PROOF,
        phase: "stored",
        fileName: "gcash.png",
        fileId: "file_kept",
        localUri: "file://gcash.png",
        progress: 1,
      },
      ocr: { status: "filled", reference: "965373469" },
      reference: "965373469",
    });
    await renderInSafeArea(<CheckoutScreen />);
    expect(await screen.findByLabelText("Payment reference")).toBeTruthy();
    expect(screen.getByLabelText("Payment reference").props.value).toBe("965373469");
    expect(screen.getByLabelText("View the payment screenshot")).toBeTruthy();

    await cleanup();
    await renderInSafeArea(<CheckoutScreen />);
    expect(await screen.findByLabelText("Payment reference")).toBeTruthy();
    expect(screen.getByLabelText("Payment reference").props.value).toBe("965373469");
    expect(screen.getByLabelText("View the payment screenshot")).toBeTruthy();
  });
});

let mockRefresh: () => Promise<void>;
jest.mock("@/hooks/useLiveRefresh", () => ({
  useLiveRefresh: (_resources: unknown, refresh: () => Promise<void>) => { mockRefresh = refresh; },
}));

it("ignores an older checkout settings failure after refresh succeeds", async () => {
  let fail!: (error: Error) => void;
  let started!: () => void;
  const firstRead = new Promise<void>((resolve) => { started = resolve; });
  api.getSettings.mockImplementationOnce(() => {
    started();
    return new Promise((_resolve, reject) => { fail = reject; });
  });
  await renderInSafeArea(<CheckoutScreen />);
  await firstRead;
  await act(async () => { await mockRefresh(); });
  expect(screen.getByText("₱25.00")).toBeTruthy();
  await act(async () => { fail(new Error("Old settings failure")); });
  expect(screen.getByText("₱25.00")).toBeTruthy();
  expect(screen.queryByText("Old settings failure")).toBeNull();
});

it.each([false, true])("waits for the restored cart before considering Home autofill: existing address %s", async (hasAddress) => {
  const home = { lat: 7.07, lng: 125.61, label: "Home" };
  const server = { lat: 7.08, lng: 125.62, label: "Server address" };
  let finish!: (value: ReturnType<typeof cart>) => void;
  api.getCart.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
  api.listAddresses.mockClear().mockResolvedValue([{ label: "Home", point: home, isDefault: true }]);
  api.setCartDropoffs.mockClear().mockResolvedValue(cart({ defaultDropoff: home }));
  useCart.setState({ cartId: "cart_1", cart: null });
  await renderInSafeArea(<CheckoutScreen />);
  expect(api.listAddresses).not.toHaveBeenCalled();
  expect(api.setCartDropoffs).not.toHaveBeenCalled();
  await act(async () => { finish(cart({ defaultDropoff: hasAddress ? server : null })); });
  if (hasAddress) {
    expect(api.setCartDropoffs).not.toHaveBeenCalled();
    expect(useCart.getState().cart?.defaultDropoff).toEqual(server);
  } else {
    await screen.findByText("Home");
    expect(api.setCartDropoffs).toHaveBeenCalledWith("cart_1", { defaultDropoff: home });
  }
});

it("checks the inclusive limit in pieces only when enabled", async () => {
  const basket = cart({ lines: [line({ quantity: 10 })] });
  api.getCart.mockResolvedValue(basket);
  useCart.setState({ cart: basket });
  api.getSettings.mockResolvedValue({ ...SETTINGS, bigOrders: { enabled: true } });
  api.checkBigOrder.mockResolvedValue({ isBigOrder: true, triggers: [
    { serviceId: "ap_flyers", subcategoryCode: "flyers", express: null,
      serviceName: "Flyers", orderedQuantity: 1000, limitQuantity: 1000, limitUnit: "pcs" },
  ] });
  await renderInSafeArea(<CheckoutScreen />);
  expect(await screen.findByText("Big order · Flyers · 1,000 pcs")).toBeTruthy();
  expect(api.checkBigOrder).toHaveBeenCalledWith([{ subcategoryCode: "flyers", quantity: 1000 }]);
});

it("does not probe an older API for limits", async () => {
  api.checkBigOrder.mockClear();
  await renderInSafeArea(<CheckoutScreen />);
  await screen.findByText("Your order");
  expect(api.checkBigOrder).not.toHaveBeenCalled();
});
