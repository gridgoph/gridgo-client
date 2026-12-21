import { act, fireEvent, screen } from "@testing-library/react-native";
import { Dimensions, Linking } from "react-native";

import HomeScreen from "@/app/(tabs)/home";
import { useHomePromos } from "@/store/homePromos";
import { davaogo, renderHome, resetHome } from "@/test/homePromoScreen";

/**
 * Home's promo slot (client#402): the default tap opens a sheet with the
 * logo, name, tag, description and one link button. One press per file.
 */

jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  listOrders: jest.fn(async () => []),
  getProductCategories: jest.fn(async () => []),
  getCart: jest.fn(async () => null),
  getHomeSummary: jest.fn(async () => {
    throw new Error("offline");
  }),
  getFeaturedPrints: jest.fn(async () => ({ items: [] })),
  getHomePromotions: jest.fn(),
  recordPromotionEvent: jest.fn(async () => undefined),
}));

jest.mock("expo-router", () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), back: jest.fn(), navigate: jest.fn() }),
  useFocusEffect: (effect: () => void) => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { useEffect } = require("react");
    useEffect(effect, [effect]);
  },
}));

// eslint-disable-next-line @typescript-eslint/no-require-imports
const api = require("@/lib/api");

const initialWindow = Dimensions.get("window");
afterEach(() => Dimensions.set({ window: initialWindow }));

beforeEach(() => {
  resetHome();
  api.recordPromotionEvent.mockClear();
});

it("keeps the Express tile alone when nothing is live", async () => {
  api.getHomePromotions.mockResolvedValue({ promotions: [] });
  await renderHome(<HomeScreen />);
  expect(await screen.findByLabelText("Express. Print your docs now")).toBeTruthy();
  expect(screen.queryByTestId("home-rotating-scroll")).toBeNull();
});

it("adapts to a long partner name, holds it offline and returns to a row after a successful refresh", async () => {
  Dimensions.set({ window: { width: 360, height: 800, scale: 2, fontScale: 1 } });
  const name = "Community printing services for schools and local businesses in Davao City";
  api.getHomePromotions.mockResolvedValue({ promotions: [davaogo({ name })] });
  await renderHome(<HomeScreen />);
  expect(await screen.findByLabelText(name + ". Partner")).toBeTruthy();
  expect(screen.getByTestId("home-bottom-tiles").props.className).toContain("flex-col");

  const refresh = () => act(async () => useHomePromos.getState().load("user_1"));
  api.getHomePromotions.mockRejectedValueOnce(new Error("offline"));
  await refresh();
  expect(screen.getByLabelText(name + ". Partner")).toBeTruthy();

  api.getHomePromotions.mockResolvedValue({ promotions: [davaogo()] });
  await refresh();
  expect(screen.getByLabelText("DavaoGo. Partner")).toBeTruthy();
  expect(screen.getByTestId("home-bottom-tiles").props.className).toContain("flex-row");
});

it("opens the sheet on a tap and counts the open, not a link tap", async () => {
  const openURL = jest.spyOn(Linking, "openURL").mockResolvedValue(true);
  api.getHomePromotions.mockResolvedValue({ promotions: [davaogo()] });
  await renderHome(<HomeScreen />);

  fireEvent.press(await screen.findByLabelText("DavaoGo. Partner"));

  expect(await screen.findByTestId("promo-sheet")).toBeTruthy();
  expect(screen.getAllByText("DavaoGo").length).toBeGreaterThan(0);
  expect(screen.getAllByText("Partner").length).toBe(2); // the tile's caption and the sheet's tag
  expect(screen.getByText("Rides and deliveries around Davao.")).toBeTruthy();
  expect(screen.getByLabelText("Visit DavaoGo")).toBeTruthy();
  expect(api.recordPromotionEvent).toHaveBeenCalledWith("promo_dgo", "open", expect.any(String));
  expect(api.recordPromotionEvent).not.toHaveBeenCalledWith("promo_dgo", "tap", expect.any(String));
  expect(openURL).not.toHaveBeenCalled();
});
