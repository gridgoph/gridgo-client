import { screen } from "@testing-library/react-native";

import { ShopRatingsPanel } from "@/components/express/ShopRatingsPanel";
import * as api from "@/lib/api";
import { parseShopRatings } from "@/lib/shopRatings";
import { renderScreen } from "@/test/renderScreen";
import { printerCard } from "@/test/whoPrintsFixtures";

jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  getShopRatings: jest.fn(),
}));

/** Invented sample data. */
const SUMMARY = parseShopRatings({
  summary: {
    average: 4.8,
    count: 126,
    starBars: [
      { stars: 5, count: 110 },
      { stars: 4, count: 12 },
      { stars: 3, count: 2 },
      { stars: 2, count: 1 },
      { stars: 1, count: 1 },
    ],
    acceptRate: { windowDays: 30, offered: 100, accepted: 94, declined: 4, timedOut: 2, rate: 0.94 },
    averageAnswerSeconds: 20,
    jobsAhead: 2,
    topTags: [
      { tag: "Clear print", count: 58 },
      { tag: "Accepted fast", count: 41 },
      { tag: "Friendly", count: 22 },
    ],
    latestReview: {
      reviewer: "Ana T.",
      qualityStars: 5,
      tags: ["Clear print"],
      comment: "Ready before I got there.",
      createdAt: new Date(Date.now() - 2 * 24 * 60 * 60_000 - 60_000).toISOString(),
    },
  },
});

const CARD = printerCard({ supplierId: "shop_a", name: "Lantaw Prints", rating: { average: 4.8, count: 126 } });

// 18CA1296, 5: the shop's ratings, in the report's order.
it("shows the average, bars, facts, top tags, latest review and Send to the shop", async () => {
  jest.mocked(api.getShopRatings).mockResolvedValue(SUMMARY);
  await renderScreen(<ShopRatingsPanel card={CARD} fulfilment="pickup" onSend={jest.fn()} onClose={jest.fn()} />);
  expect(await screen.findByText("4.8")).toBeTruthy();
  expect(api.getShopRatings).toHaveBeenCalledWith("shop_a");
  expect(screen.getByText("Lantaw Prints")).toBeTruthy();
  expect(screen.getByText("Shop · Verified · Open now")).toBeTruthy();
  expect(screen.getByText("126 ratings")).toBeTruthy();
  expect(screen.getByLabelText("5 stars, 110")).toBeTruthy();
  expect(screen.getByLabelText("Accepts 94% of orders")).toBeTruthy();
  expect(screen.getByLabelText("Answers in ~20 s")).toBeTruthy();
  expect(screen.getByLabelText("GRIDGO queue 2 ahead")).toBeTruthy();
  expect(screen.getByText("Clear print · 58")).toBeTruthy();
  expect(screen.getByText("Friendly · 22")).toBeTruthy();
  expect(screen.getByText("Ana T.")).toBeTruthy();
  expect(screen.getByText("2 days ago")).toBeTruthy();
  expect(screen.getByText("Ready before I got there.")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Send to Lantaw Prints" })).toBeTruthy();
});

it("draws no stars or count before the fifth review", async () => {
  jest.mocked(api.getShopRatings).mockResolvedValue(null);
  await renderScreen(<ShopRatingsPanel card={CARD} fulfilment="pickup" onSend={jest.fn()} onClose={jest.fn()} />);
  expect(await screen.findByText("No ratings to show yet.")).toBeTruthy();
  expect(screen.queryByText("4.8")).toBeNull();
  expect(screen.queryByText(/ratings$/)).toBeNull();
});

it("never names a home printer's person or place", async () => {
  jest.mocked(api.getShopRatings).mockResolvedValue(SUMMARY);
  const home = printerCard({ supplierId: "home_1", name: "Private Name", printerType: "home", rating: { average: 4.8, count: 126 } });
  await renderScreen(<ShopRatingsPanel card={home} fulfilment="pickup" onSend={jest.fn()} onClose={jest.fn()} />);
  expect(await screen.findByText("Home printer")).toBeTruthy();
  expect(screen.getByText("Home · Verified · Open now")).toBeTruthy();
  expect(screen.queryByText(/Private Name/)).toBeNull();
});
