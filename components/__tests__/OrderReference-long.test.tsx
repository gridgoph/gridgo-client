import { render, screen } from "@testing-library/react-native";
import { Dimensions, StyleSheet } from "react-native";

import { OrderReference } from "@/components/OrderReference";

const classes = (node: { props: { className?: string } } | null | undefined) => (node?.props.className ?? "").split(" ");

const UUID = "3f2c1a9e-1b2c-4d5e-8f90-123456789abc";

beforeEach(() => {
  // Astra's view: text 2.0 on a 320dp page.
  Dimensions.set({ window: { width: 320, height: 800, scale: 2, fontScale: 2 } });
});

/*
  Astra, dev-layout-20261219: a completed Express order with a full UUID reference. At text
  2.0 on 320dp the one-line reference ran past the card edge and its ellipsis hid the digits.
  Jest cannot measure the line, so this pins what keeps it inside: the chip may not be wider
  than its row, and the reference wraps (at its hyphens) instead of being cut short.
*/
it("keeps a full UUID reference inside its chip and shows every digit", async () => {
  await render(<OrderReference id={UUID} />);
  const text = screen.getByText("3F2C1A9E-1B2C-4D5E-8F90-123456789ABC");
  expect(text.props.numberOfLines).toBeUndefined();
  expect(classes(text)).toEqual(expect.arrayContaining(["min-w-0", "shrink"]));
  const chip = screen.getByTestId("order-reference");
  expect(classes(chip)).toEqual(expect.arrayContaining(["max-w-full", "rounded-md"]));
  expect(chip.props.accessibilityLabel).toBe("Order reference 3F2C1A9E 1B2C 4D5E 8F90 123456789ABC");
  // The hash keeps its size beside the wrapped reference (it was squeezed to a dot).
  const hash = chip.children[0] as { props: { style?: unknown } };
  expect(StyleSheet.flatten(hash.props.style as never)).toMatchObject({ flexShrink: 0 });
});

it("leaves a grouped delivery reference the pill it was, on one line", async () => {
  await render(<OrderReference id="ord_3ff0128e105a" />);
  const text = screen.getByText("3FF0-128E-105A");
  expect(text.props.numberOfLines).toBe(1);
  expect(classes(text)).not.toContain("shrink");
  expect(classes(screen.getByTestId("order-reference"))).toContain("rounded-pill");
});

/*
  Review of gridgo-client#690, F3: the longest grouped reference, "3FF0-128E-105A-77C1", kept
  the one-line pill and read "3FF0-128E-105A-77…" at text 2.0 on 320 and 360. It wraps at a
  hyphen instead, as the UUID does; on one line it draws as the pill it was.
*/
it("lets the longest grouped reference wrap rather than lose its last digits", async () => {
  await render(<OrderReference id="ord_3ff0128e105a77c1" />);
  const text = screen.getByText("3FF0-128E-105A-77C1");
  expect(text.props.numberOfLines).toBeUndefined();
  expect(classes(text)).toEqual(expect.arrayContaining(["min-w-0", "shrink"]));
  expect(classes(screen.getByTestId("order-reference"))).toEqual(expect.arrayContaining(["max-w-full", "rounded-md"]));
});
