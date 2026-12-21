import { fireEvent, render, screen } from "@testing-library/react-native";
import { Dimensions, StyleSheet } from "react-native";

import { HomeExpressTile } from "@/components/HomeExpressTile";
import { HomeFeaturedPrints } from "@/components/HomeFeaturedPrints";
import { HomeRotatingTile } from "@/components/HomeRotatingTile";
import { HomeSearch } from "@/components/HomeSearch";
import { homeTilesStack } from "@/components/HomeTileSlots";
import type { HomePromotion } from "@/lib/homePromos";
import { featuredPrintsFrom } from "@/lib/homeSamples";

jest.mock("expo-router", () => ({
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), back: jest.fn() }),
  useFocusEffect: (effect: () => void) => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { useEffect } = require("react");
    useEffect(effect, [effect]);
  },
}));

const SAMPLES = featuredPrintsFrom({
  items: [
    {
      id: "sci_cards",
      name: "Business cards",
      categoryCode: "marketing_collateral",
      subcategoryCode: "business_cards",
      clientFromPriceMinor: 72_500,
      pricingUnit: "per_pack_100",
      photos: [],
    },
  ],
});

const PROMO: HomePromotion = {
  id: "promo_davaogo",
  name: "DavaoGo",
  logoUrl: null,
  cardImageUrl: null,
  imageUrl: null,
  description: "",
  tag: "partner",
  linkText: "Visit DavaoGo",
  linkUrl: "https://davaogo.example",
  tapAction: "sheet",
  style: "yellow",
  color: null,
};

afterEach(() => {
  Dimensions.set({ window: { width: 390, height: 844, scale: 2, fontScale: 1 } });
});

it("lets the Featured prints header wrap so See all stays on screen at 2.0x text", async () => {
  Dimensions.set({ window: { width: 390, height: 844, scale: 2, fontScale: 2 } });
  await render(<HomeFeaturedPrints samples={SAMPLES} loading={false} onPick={jest.fn()} onSeeAll={jest.fn()} />);

  const header = screen.getByTestId("featured-prints-header");
  expect(header.props.className).toContain("flex-wrap");

  const heading = screen.getByText("Featured prints");
  expect(heading.props.className).toContain("shrink");
  expect(StyleSheet.flatten(heading.props.style)).toMatchObject({ minWidth: 0 });

  const seeAll = screen.getByRole("button", { name: "See all prints" });
  expect(seeAll.props.className).toContain("shrink-0");
});

it("stacks Home's lower tiles into one full-width column at 2.0x and on narrow phones at 1.35x, keeping 1.0x side by side", () => {
  expect(homeTilesStack(320, 1.0)).toBe(false);
  expect(homeTilesStack(390, 1.0)).toBe(false);
  expect(homeTilesStack(390, 1.35)).toBe(false);
  expect(homeTilesStack(320, 1.35)).toBe(true);
  expect(homeTilesStack(390, 1.5)).toBe(true);
  expect(homeTilesStack(390, 2.0)).toBe(true);
  expect(homeTilesStack(320, 2.0)).toBe(true);
});

it("keeps a long promotion from stretching the job card and recovers when the feed changes", () => {
  const longName = { ...PROMO, name: "Davao print and design cooperative for schools and local businesses" };
  const longLink = { ...PROMO, linkText: "Reserve a slot for your entire campus group today" };
  expect(homeTilesStack(360, 1, [PROMO])).toBe(false);
  expect(homeTilesStack(360, 1, [PROMO, longName])).toBe(true);
  expect(homeTilesStack(360, 1, [longLink])).toBe(true);
  expect(homeTilesStack(820, 1, [longName])).toBe(false);
  expect(homeTilesStack(360, 1, [])).toBe(false);
});

it("drops flexBasis 0 on HomeRotatingTile when stacked so the full-width carousel keeps its height", async () => {
  await render(
    <HomeRotatingTile
      stacked
      reorder={<HomeExpressTile onPress={jest.fn()} />}
      promos={[PROMO]}
      onPromoPress={jest.fn()}
      onPromoShown={jest.fn()}
    />,
  );

  const rotator = screen.getByTestId("home-rotating-tile");
  expect(rotator.props.className).toContain("w-full");
  expect(StyleSheet.flatten(rotator.props.style)?.flexBasis).toBeUndefined();
});

// Event-firing test placed last (AGENTS.md, "Running and testing").
it("keeps the Home search placeholder on one unclipped line at 2.0x while leaving 1.0x native", async () => {
  Dimensions.set({ window: { width: 390, height: 844, scale: 2, fontScale: 1 } });
  const first = await render(
    <HomeSearch categories={[]} placeholder="Hello Maria, what are we printing?" onPick={jest.fn()} onOpenPicker={jest.fn()} />,
  );
  expect(screen.getByTestId("home-search-pill").props.className).toContain("rounded-pill");
  expect(screen.queryByTestId("home-search-placeholder")).toBeNull();

  const inputAt1x = screen.getByLabelText("Search what GRIDGO prints");
  const inputTokens = String(inputAt1x.props.className).split(/\s+/);
  expect(inputTokens).toContain("min-h-12");
  expect(inputTokens).not.toContain("h-12");
  expect(inputAt1x.props.placeholder).toBe("Hello Maria, what are we printing?");

  await first.unmount();

  Dimensions.set({ window: { width: 390, height: 844, scale: 2, fontScale: 2 } });
  await render(
    <HomeSearch categories={[]} placeholder="Hello Maria, what are we printing?" onPick={jest.fn()} onOpenPicker={jest.fn()} />,
  );
  expect(screen.getByTestId("home-search-pill").props.className).toContain("rounded-xl");
  expect(screen.getByTestId("home-search-pill").props.className).toContain("min-h-12");

  // Android EditText wraps native placeholder hints even when single-line; at large
  // font scale, TextInput hides the native hint colour and draws a single-line Text hint.
  const inputAt2x = screen.getByLabelText("Search what GRIDGO prints");
  expect(inputAt2x.props.placeholder).toBe("Hello Maria, what are we printing?");
  expect(inputAt2x.props.placeholderTextColor).toBe("transparent");
  expect(inputAt2x.props.numberOfLines).toBe(1);
  expect(inputAt2x.props.maxFontSizeMultiplier).toBe(1.5);

  const hint = screen.getByTestId("home-search-placeholder", { includeHiddenElements: true });
  expect(hint.props.numberOfLines).toBe(1);
  expect(hint.props.ellipsizeMode).toBe("tail");
  expect(hint.props.maxFontSizeMultiplier).toBe(1.5);
  expect(hint.props.children).toBe("Search prints");

  // Typing immediately clears the single-line placeholder overlay.
  await fireEvent.changeText(inputAt2x, "flyer");
  expect(screen.queryByTestId("home-search-placeholder", { includeHiddenElements: true })).toBeNull();
});
