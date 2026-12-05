import { fireEvent, render, screen } from "@testing-library/react-native";

import { AskPriceCard } from "@/components/express/PrinterCard";
import { useArtworkRights } from "@/store/artworkRights";
import { printerCard } from "@/test/whoPrintsFixtures";

// gridgo-api#530: the card of a shop with no live rate. One press per test (AGENTS.md).
const card = printerCard({
  supplierId: "ask_1",
  name: "Bajada Copy Centre",
  catalogItemIds: [],
  askPrice: true,
  expressAvailable: false,
  selectable: false,
  distanceMeters: 300,
  walkingTimeMinutes: 4,
});
const props = { card, fulfilment: "pickup" as const, rightsScope: "express", onOpenPolicy: jest.fn(), onClose: jest.fn() };

it("names the shop, its open state and distance, says there is no price yet, and waits for the rights tick", async () => {
  useArtworkRights.getState().setAgreed("express", false);
  await render(<AskPriceCard {...props} onAsk={jest.fn()} />);
  expect(screen.getByText("Bajada Copy Centre")).toBeTruthy();
  expect(screen.getByText("Open now · 300 m · 4 min walk")).toBeTruthy();
  expect(screen.getByText("No price yet")).toBeTruthy();
  expect(screen.queryByText(/₱/)).toBeNull();
  expect(screen.getByRole("button", { name: "Ask this shop" })).toBeDisabled();
});

it("says GRIDGO's delivery fare when delivering, and still no printing price", async () => {
  useArtworkRights.getState().setAgreed("express", false);
  await render(<AskPriceCard {...props} fulfilment="delivery" card={{ ...card, deliveryFareMinor: 8900 }} onAsk={jest.fn()} />);
  expect(screen.getByText(/^Delivery ₱89\. The shop gets 1 minute/)).toBeTruthy();
  expect(screen.getAllByText(/₱/)).toHaveLength(1);
});

it("asks the shop once the rights are ticked", async () => {
  useArtworkRights.getState().setAgreed("express", true);
  const onAsk = jest.fn();
  await render(<AskPriceCard {...props} onAsk={onAsk} />);
  await fireEvent.press(screen.getByRole("button", { name: "Ask this shop" }));
  expect(onAsk).toHaveBeenCalledTimes(1);
});
