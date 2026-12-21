import { render, screen, within } from "@testing-library/react-native";
import { Dimensions } from "react-native";

import { NotificationCard } from "@/components/NotificationCard";
import type { Notification } from "@/lib/api";

function update(orderId: string, orderTitle = "Standard flyer"): Notification {
  return {
    id: `ntf_${orderId}`,
    userId: "user_client",
    read: false,
    at: "2026-12-19T01:05:00.000Z",
    type: "order_ready",
    orderId,
    orderTitle,
    orderState: "ready_for_dispatch",
    title: "Your order is ready",
    body: "Collect it at the shop.",
  } as Notification;
}

const card = (orderId: string, orderTitle?: string) => {
  const latest = update(orderId, orderTitle);
  return (
    <NotificationCard
      group={{ key: orderId, orderId, latest, items: [latest] }}
      read={false}
      onOpen={() => {}}
      onMarkRead={() => {}}
    />
  );
};

const normal = Dimensions.get("window");
afterEach(() => Dimensions.set({ window: normal }));

// Regressions #689 and #690. No label shares a row with the reference, even
// before the first layout pass or after a font-size change.
it.each([
  ["3f2c1a9e-1b2c-4d5e-8f90-123456789abc", "3F2C1A9E-1B2C-4D5E-8F90-123456789ABC"],
  ["ord_3ff0128e105a77c1", "3FF0-128E-105A-77C1"],
  ["ord_3ff0128e105a", "3FF0-128E-105A"],
])("keeps the full job name separate from %s at large text", async (id, reference) => {
  Dimensions.set({ window: { width: 320, height: 800, scale: 2, fontScale: 2 } });
  const name = "Thesis hardbound copies for Maria Santos, 3 sets";
  await render(card(id, name));
  const heading = within(screen.getByTestId("notification-heading"));
  const footer = within(screen.getByTestId("notification-job-line"));
  expect(heading.getByText(name).props.numberOfLines).toBeUndefined();
  expect(heading.queryByText(reference)).toBeNull();
  const ref = footer.getByText(reference);
  if (reference.length >= 19) expect(ref.props.numberOfLines).toBeUndefined();
  expect(footer.queryByText(name)).toBeNull();
  expect(screen.getByLabelText(/Unread.*Thesis hardbound.*Order reference/)).toBeTruthy();
});

it("leads with the update title when a job has no name and still shows its full reference", async () => {
  await render(card("ord_3ff0128e105a77c1", ""));
  expect(within(screen.getByTestId("notification-heading")).getByText("Your order is ready")).toBeTruthy();
  expect(screen.getByText("3FF0-128E-105A-77C1").props.numberOfLines).toBeUndefined();
});
