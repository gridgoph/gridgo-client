import { render, screen, within } from "@testing-library/react-native";
import { Dimensions } from "react-native";

import { NotificationCard } from "@/components/NotificationCard";
import type { Notification } from "@/lib/api";

const classes = (node: { props: { className?: string } } | null | undefined) => String(node?.props.className ?? "").split(" ");

function update(orderId: string): Notification {
  return {
    id: `ntf_${orderId}`,
    userId: "user_client",
    read: false,
    at: "2026-12-19T01:05:00.000Z",
    type: "order_ready",
    orderId,
    orderTitle: "Standard flyer",
    orderState: "ready_for_dispatch",
    title: "Your order is ready",
    body: "Collect it at the shop.",
  } as Notification;
}

const card = (orderId: string) => {
  const latest = update(orderId);
  return (
    <NotificationCard
      group={{ key: orderId, orderId, latest, items: [latest] }}
      read={false}
      onOpen={() => {}}
      onMarkRead={() => {}}
    />
  );
};

beforeEach(() => {
  // The reviewer's view: text 2.0 on a 320dp page.
  Dimensions.set({ window: { width: 320, height: 800, scale: 2, fontScale: 2 } });
});

/*
  Review of gridgo-client#689: a full UUID reference wraps in its chip, and on the
  notification card the chip shared one no-wrap row with the job's name and the chevron, so
  at 320 and 360 those two shrank to nothing. The long reference now has a line of its own;
  the job's name keeps a row with the chevron, with the width to show it.
*/
it("gives a full UUID reference its own line, above the job's name", async () => {
  await render(card("3f2c1a9e-1b2c-4d5e-8f90-123456789abc"));

  const block = screen.getByTestId("notification-job-long-reference");
  expect(within(block).getByText("3F2C1A9E-1B2C-4D5E-8F90-123456789ABC")).toBeTruthy();
  const name = within(block).getByText("Standard flyer");
  // The name's row holds the name and the chevron, never the reference.
  const row = name.parent!;
  expect(classes(row)).toContain("flex-row");
  expect(within(row).queryByText("3F2C1A9E-1B2C-4D5E-8F90-123456789ABC")).toBeNull();
  expect(classes(name)).toEqual(expect.arrayContaining(["min-w-0", "flex-1"]));
});

it("keeps a grouped reference on the job's line, as before", async () => {
  await render(card("ord_3ff0128e105a"));

  expect(screen.queryByTestId("notification-job-long-reference")).toBeNull();
  const row = screen.getByText("Standard flyer").parent!;
  expect(classes(row)).toContain("flex-row");
  // The reference chip sits on the same row as the name.
  expect(within(row).getByText("3FF0-128E-105A")).toBeTruthy();
});
