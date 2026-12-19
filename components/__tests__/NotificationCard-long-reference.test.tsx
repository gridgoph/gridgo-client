import { fireEvent, render, screen, within } from "@testing-library/react-native";
import { Dimensions } from "react-native";

import { NotificationCard } from "@/components/NotificationCard";
import type { Notification } from "@/lib/api";

const classes = (node: { props: { className?: string } } | null | undefined) => String(node?.props.className ?? "").split(" ");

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

  const block = screen.getByTestId("notification-job-line");
  expect(String(block.props.className)).not.toContain("flex-row");
  expect(within(block).getByText("3F2C1A9E-1B2C-4D5E-8F90-123456789ABC")).toBeTruthy();
  const name = within(block).getByText("Standard flyer");
  // The name's row holds the name and the chevron, never the reference.
  const row = name.parent!;
  expect(classes(row)).toContain("flex-row");
  expect(within(row).queryByText("3F2C1A9E-1B2C-4D5E-8F90-123456789ABC")).toBeNull();
  expect(classes(name)).toEqual(expect.arrayContaining(["min-w-0", "flex-1"]));
});

const layout = (width: number) => ({ nativeEvent: { layout: { width, height: 20, x: 0, y: 0 } } });
const hidden = { includeHiddenElements: true };

/**
 * Lays the job's line out `line` wide with the chip at its own width `chip`, and the name's
 * words and its whole single line at the given widths (the last number is the whole line).
 */
async function lay(line: number, chip: number, widths: number[]) {
  const words = widths.slice(0, -1);
  const whole = widths[widths.length - 1];
  await fireEvent(screen.getByTestId("notification-job-line"), "layout", layout(line));
  await fireEvent(screen.getByTestId("notification-job-reference"), "layout", layout(chip));
  await fireEvent(screen.getByTestId("notification-job-name-measure-whole", hidden), "layout", layout(whole));
  for (const [index, width] of words.entries()) {
    await fireEvent(screen.getByTestId(`notification-job-name-measure-word-${index}`, hidden), "layout", layout(width));
  }
}

/** True when the reference shares the name's row, as it always did at 1x. */
function sharesRow(reference: string, name = "Standard flyer"): boolean {
  const row = screen.getByText(name).parent!;
  return classes(row).includes("flex-row") && within(row).queryByText(reference) != null;
}

/*
  The same row with a grouped reference, at text 2.0: the chip left "Standard flyer" a
  sliver, read as "S." on 360 and nothing at all on 320. Measured, the reference takes its
  own line when the name does not fit beside it whole.
*/
it("gives a grouped reference its own line at 2.0 on 320 and 360, where the name does not fit beside it", async () => {
  await render(card("ord_3ff0128e105a"));
  // 320 at 2.0: a 254 dp line, a 190 dp chip and the chevron leave 30 for a 140 dp name.
  await lay(254, 190, [94, 46, 140]);
  expect(sharesRow("3FF0-128E-105A")).toBe(false);
  const name = screen.getByText("Standard flyer");
  // Whole on its own line, wrapping between words up to two lines.
  expect(name.props.numberOfLines).toBe(2);
  // The name's row is the name and the chevron.
  expect(name.parent!.children).toHaveLength(2);
  // 360 at 2.0: 294 dp leaves 70, still short of the name.
  await lay(294, 190, [94, 46, 140]);
  expect(sharesRow("3FF0-128E-105A")).toBe(false);
});

it("keeps a grouped reference on the job's line at 1.0, on 360 and on 320", async () => {
  await render(card("ord_3ff0128e105a"));
  // 1.0: a 110 dp chip and a 70 dp name.
  await lay(294, 110, [47, 23, 70]);
  expect(sharesRow("3FF0-128E-105A")).toBe(true);
  await lay(254, 110, [47, 23, 70]);
  expect(sharesRow("3FF0-128E-105A")).toBe(true);
  expect(screen.getByText("Standard flyer").props.numberOfLines).toBe(1);
});

it("puts the reference back on the name's row when the line has room again", async () => {
  await render(card("ord_3ff0128e105a"));
  await lay(254, 190, [94, 46, 140]);
  expect(sharesRow("3FF0-128E-105A")).toBe(false);
  // On its own line the chip keeps its own width, so what it measures is still the chip and
  // not the line (stretched, it measured the line and the row never came back).
  expect(classes(screen.getByTestId("notification-job-reference"))).toEqual(
    expect.arrayContaining(["self-start", "max-w-full"]),
  );
  // Wider, or back at 1.0: the name fits beside the chip again.
  await lay(860, 110, [47, 23, 70]);
  expect(sharesRow("3FF0-128E-105A")).toBe(true);
  // On the row the wrapper adds nothing, so the chip stays centred as before.
  expect(screen.getByTestId("notification-job-reference").props.className).toBeUndefined();
});

it("keeps a long job name on the reference's row at 1.0, cut to one line as before", async () => {
  const title = "Thesis hardbound copies for Maria Santos, 3 sets";
  await render(card("ord_3ff0128e105a", title));
  // 320 at 1.0: a 110 dp chip leaves 110 beside it; the longest word, "hardbound", is 58.
  await lay(254, 110, [38, 58, 44, 18, 32, 44, 8, 26, 290]);
  expect(sharesRow("3FF0-128E-105A", title)).toBe(true);
  expect(screen.getByText(title).props.numberOfLines).toBe(1);
  await lay(294, 110, [38, 58, 44, 18, 32, 44, 8, 26, 290]);
  expect(sharesRow("3FF0-128E-105A", title)).toBe(true);
});

it("keeps a grouped reference on the job's line until it is measured", async () => {
  await render(card("ord_3ff0128e105a"));
  expect(sharesRow("3FF0-128E-105A")).toBe(true);
});

/*
  Review of gridgo-client#690, F3: a 19-character grouped reference at text 2.0. Its chip is
  wider than the 320 line, so it takes its own line, and there it wraps instead of being cut.
*/
it("gives the longest grouped reference its own line at 2.0 and lets it wrap there", async () => {
  await render(card("ord_3ff0128e105a77c1"));
  await lay(254, 300, [94, 46, 140]);
  expect(sharesRow("3FF0-128E-105A-77C1")).toBe(false);
  const reference = screen.getByText("3FF0-128E-105A-77C1");
  expect(reference.props.numberOfLines).toBeUndefined();
  // The wrapper is no wider than the line, so the chip's own max-w-full holds it in the card.
  expect(classes(screen.getByTestId("notification-job-reference"))).toEqual(expect.arrayContaining(["self-start", "max-w-full"]));
});

it("keeps the longest grouped reference on the job's line at 1.0, where it fits", async () => {
  await render(card("ord_3ff0128e105a77c1"));
  // 360 at 1.0: a 150 dp chip leaves 110 beside it for a 70 dp name.
  await lay(294, 150, [47, 23, 70]);
  expect(sharesRow("3FF0-128E-105A-77C1")).toBe(true);
});

it("lets a reference wider than the row shrink and wrap there when the job has no name", async () => {
  const latest = { ...update("ord_3ff0128e105a77c1"), orderTitle: undefined } as Notification;
  await render(
    <NotificationCard group={{ key: "k", orderId: latest.orderId!, latest, items: [latest] }} read={false} onOpen={() => {}} onMarkRead={() => {}} />,
  );
  await fireEvent(screen.getByTestId("notification-job-line"), "layout", layout(254));
  await fireEvent(screen.getByTestId("notification-job-reference"), "layout", layout(220));
  // No name to make room for: it keeps the row, held inside it.
  expect(classes(screen.getByTestId("notification-job-line"))).toContain("flex-row");
  expect(classes(screen.getByTestId("notification-job-reference"))).toEqual(expect.arrayContaining(["min-w-0", "shrink"]));
  expect(screen.getByText("3FF0-128E-105A-77C1").props.numberOfLines).toBeUndefined();
});
