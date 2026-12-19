import { fireEvent, render, screen } from "@testing-library/react-native";

import { OrderStageRail } from "@/components/OrderStageRail";

const layout = (width: number) => ({ nativeEvent: { layout: { width, height: 16, x: 0, y: 0 } } });

/** Lays the rail out at `railWidth`, with every stage name `nameWidth` wide on one line. */
async function laidOut(railWidth: number, nameWidth: number) {
  await render(<OrderStageRail currentIndex={2} kind="collect" variant="compact" />);
  const rail = screen.getByLabelText("Stage 3 of 4: To office");
  await fireEvent(rail, "layout", layout(railWidth));
  for (const name of ["Order", "Printing", "To office", "Counter"]) {
    const [, measuring] = screen.getAllByText(name, { includeHiddenElements: true });
    await fireEvent(measuring.parent!, "layout", layout(nameWidth));
  }
}

// QA dev-voucherhistory-20261218: at text 2.0 on a 320 dp phone "To office" read "To offi…",
// and wrapped, "Printing" broke mid-word. A name never truncates or breaks.
describe("the compact stage rail", () => {
  it("names every segment while each name fits its column", async () => {
    await laidOut(300, 60);
    expect(screen.getAllByText("Printing", { includeHiddenElements: true })).toHaveLength(2);
    expect(screen.queryByText("Step 3 of 4")).toBeNull();
  });

  it("names the current stage once, whole, when a name is wider than its column", async () => {
    await laidOut(238, 70);
    // Only the measuring copy of the other names is left, out of the accessibility tree.
    expect(screen.queryByText("Printing")).toBeNull();
    expect(screen.getByText("To office").props.numberOfLines).toBeUndefined();
    expect(screen.getByText("Step 3 of 4")).toBeTruthy();
  });
});
