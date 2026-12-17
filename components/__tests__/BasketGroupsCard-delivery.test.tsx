import { cleanup, render, screen } from "@testing-library/react-native";

import { BasketGroupsCard } from "@/components/BasketGroupsCard";
import { DATE_EARLY, DATE_LATE, placedBasket } from "@/test/multiShopFixtures";
import { refundOrder } from "@/test/refundFixtures";

afterEach(async () => {
  await cleanup();
});

// gridgo-api#275: a shop sent separately is one order per delivery.
it("says which of a shop's deliveries each order is", async () => {
  const placed = placedBasket(["production", "production", "production"]);
  const basket = {
    ...placed,
    deadline: null,
    groups: [
      { ...placed.groups[0], label: "Shop A", deadline: DATE_EARLY, deliveryNumber: 1, shopDeliveryCount: 2 },
      { ...placed.groups[1], label: "Shop A", deadline: DATE_LATE, deliveryNumber: 2, shopDeliveryCount: 2 },
    ],
  };
  const order = refundOrder({ id: "ord_a", basketId: basket.id, groupLabel: "Shop A", deliveryNumber: 1, shopDeliveryCount: 2 });

  await render(<BasketGroupsCard order={order} basket={basket} onSelect={jest.fn()} />);

  expect(screen.getByText("Shop A, delivery 1 of 2")).toBeTruthy();
  expect(screen.getByText("Shop A, delivery 2 of 2")).toBeTruthy();
});

it("leaves a shop delivering once as it was", async () => {
  const basket = placedBasket();
  const order = refundOrder({ id: "ord_a", basketId: basket.id, groupLabel: "Shop A" });

  await render(<BasketGroupsCard order={order} basket={basket} onSelect={jest.fn()} />);

  expect(screen.getByText("Shop A")).toBeTruthy();
  expect(screen.queryByText(/delivery \d of \d/)).toBeNull();
});

it("says cash is paid to each rider, never that the order is already paid", async () => {
  const cash = { method: "cash" as const, status: "due", version: 1 };
  const placed = placedBasket(["payment_authorized", "payment_authorized", "payment_authorized"]);
  const order = refundOrder({ id: "ord_a", basketId: placed.id, groupLabel: "Shop A", state: "payment_authorized", fulfillmentMode: "delivery", cash });
  const basket = { ...placed, groups: placed.groups.map((group) => ({ ...group, order: { ...order, id: group.orderId } })) };

  await render(<BasketGroupsCard order={order} basket={basket} onSelect={jest.fn()} />);

  expect(screen.getByText(/You pay each rider in cash\./)).toBeTruthy();
  expect(screen.getAllByText("Ready for production")).toHaveLength(3);
  expect(screen.queryByText(/You paid|Payment confirmed/)).toBeNull();
});
