import { cleanup, screen } from "@testing-library/react-native";

import CheckoutScreen from "@/app/checkout";
import type { Cart, CatalogPhoto } from "@/lib/api";
import { useCart } from "@/store/cart";
import { useCheckoutPayment } from "@/store/checkoutPayment";
import { useDesignLink } from "@/store/designLink";
import {
  CHECKOUT_SETTINGS,
  checkoutCart,
  checkoutLine,
  checkoutListing,
  renderInSafeArea,
} from "@/test/checkoutFixtures";
import { imageSource } from "@/test/imageSource";
import { agreeArtworkRights } from "@/test/legalGate";

jest.mock("expo-router", () => ({
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), navigate: jest.fn(), dismissTo: jest.fn(), back: jest.fn() }),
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
    listAddresses: jest.fn(),
    setCartDropoffs: jest.fn(),
    checkArtworkLink: jest.fn(),
    checkoutCart: jest.fn(),
  };
});

jest.mock("@/hooks/usePaymentProof", () => ({
  usePaymentProof: () => ({
    state: { phase: "stored", fileName: "receipt.jpg", fileId: "file_proof", localUri: "file://r.jpg", progress: 1, error: null },
    ocr: { status: "idle", reference: null },
    pick: jest.fn(),
    reset: jest.fn(),
  }),
}));

// eslint-disable-next-line @typescript-eslint/no-require-imports
const api = require("@/lib/api");

function show(cart: Cart) {
  agreeArtworkRights(`cart:${cart.id}`);
  api.getCart.mockResolvedValue(cart);
  useCart.setState({ cartId: cart.id, cart, loading: false, busy: false, error: null, hydrated: true });
  return renderInSafeArea(<CheckoutScreen />);
}

beforeEach(() => {
  api.getSettings.mockResolvedValue(CHECKOUT_SETTINGS);
  api.listAddresses.mockResolvedValue([]);
  useDesignLink.getState().reset();
  useCheckoutPayment.getState().reset();
});

afterEach(async () => {
  await cleanup();
});

describe("checkout line photo small copies (gridgo-api#629)", () => {
  it("draws thumbUrl + thumbCacheKey when present and falls back to downloadUrl + fileId when absent", async () => {
    const withCopy: CatalogPhoto = {
      fileId: "file_1",
      sortOrder: 0,
      altText: "Flyers",
      url: "/catalog/media/file_1",
      downloadUrl: "https://storage.example/orig_1.jpg?sig=1",
      downloadUrlExpiresAt: "2999-01-01T00:00:00.000Z",
      thumbUrl: "https://storage.example/thumb_1.webp?sig=1",
      thumbCacheKey: "file_1:thumb-v1",
      hasSmallCopy: true,
    };
    const legacy: CatalogPhoto = {
      fileId: "file_2",
      sortOrder: 0,
      altText: "Cards",
      url: "/catalog/media/file_2",
      downloadUrl: "https://storage.example/orig_2.jpg?sig=1",
      downloadUrlExpiresAt: "2999-01-01T00:00:00.000Z",
    };

    await show(
      checkoutCart({
        lines: [
          checkoutLine({ id: "cline_1", listing: checkoutListing({ photos: [withCopy] }) }),
          checkoutLine({ id: "cline_2", listing: checkoutListing({ id: "sci_2", name: "Cards", photos: [legacy] }) }),
        ],
      }),
    );
    await screen.findByText("WHAT GRIDGO IS PRINTING");

    const photos = screen.getAllByTestId("sample-photo-image");
    expect(photos).toHaveLength(2);
    expect(imageSource(photos[0])).toEqual({
      uri: "https://storage.example/thumb_1.webp?sig=1",
      cacheKey: "file_1:thumb-v1",
    });
    expect(imageSource(photos[1])).toEqual({
      uri: "https://storage.example/orig_2.jpg?sig=1",
      cacheKey: "file_2",
    });
  });
});
