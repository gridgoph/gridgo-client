import { render, screen } from "@testing-library/react-native";

import { PrinterCard } from "@/components/express/PrinterCard";
import { printerCard } from "@/test/whoPrintsFixtures";

// 862A3564 / gridgo-client#484: the Top Shop badge on the map card.
const badge = { type: "top_shop", month: "2026-11", validFrom: "2026-11-30T16:00:00.000Z", validUntil: "2099-01-01T00:00:00.000Z" };
const props = { fulfilment: "pickup" as const, shopPrices: true, feeVisible: false, revealedOn: "accept" as const, onSend: jest.fn(), onClose: jest.fn() };

it("draws TOP SHOP with the month beside the stars on a shop that earned it, and no rank or score", async () => {
  const card = printerCard({ name: "Sample Copy Hub", topShop: true, topShopBadge: badge, rating: { average: 4.9, count: 58 } });
  await render(<PrinterCard {...props} card={card} />);
  expect(screen.getByText("TOP SHOP · NOV")).toBeTruthy();
  expect(screen.getByText("4.9")).toBeTruthy();
  expect(screen.queryByText(/score|rank|#\d/i)).toBeNull();
});

it("draws no badge on a shop without the award", async () => {
  await render(<PrinterCard {...props} card={printerCard({ topShop: false, topShopBadge: null })} />);
  expect(screen.queryByText(/TOP SHOP/)).toBeNull();
  expect(screen.getByText("Verified shop")).toBeTruthy();
});
