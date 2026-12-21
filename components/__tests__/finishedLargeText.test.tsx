import { fireEvent, render, screen, within } from "@testing-library/react-native";

import { LatestProgressCard } from "@/components/LatestProgressCard";
import type { Order } from "@/lib/api";
import { ORDER_SECTIONS_FOLDED, useOrderSections } from "@/store/orderSections";
import { readyPickup } from "@/test/pickupRouteFixtures";

jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  getFileDownloadUrl: jest.fn(),
}));

const layout = (width: number) => ({ nativeEvent: { layout: { width, height: 16, x: 0, y: 0 } } });
const SHOP_NAMES = ["Order", "Printing", "Ready", "Collected"];

/** Lays the card's rail out `railWidth` wide, with every stage name `nameWidth` wide on one line. */
async function layRail(label: string, railWidth: number, nameWidth: number) {
  await fireEvent(screen.getByLabelText(label), "layout", layout(railWidth));
  for (const name of SHOP_NAMES) {
    const copies = screen.getAllByText(name, { includeHiddenElements: true });
    await fireEvent(copies.at(-1)!.parent!, "layout", layout(nameWidth));
  }
}

// Combined with #683: an Express pickup is collected at the shop, and its stage names stay whole
// at large text (Astra, dev-finished-20261218 and dev-voucherhistory-20261218).
describe("an Express shop pickup's Latest progress at large text", () => {
  const pickup = () => readyPickup({ payment: { method: "cash_at_pickup", release: null, review: null, status: "not_submitted", options: null } });
  beforeEach(() => useOrderSections.setState({ open: { ...ORDER_SECTIONS_FOLDED, history: false } }));

  it("says it is ready at the shop and names every stage whole while the names fit", async () => {
    await render(<LatestProgressCard order={pickup()} />);
    await layRail("Stage 3 of 4: Ready", 296, 60);
    expect(screen.getAllByText("Ready for pickup at the shop").length).toBeGreaterThan(0);
    expect(screen.queryByText(/rider|GRIDGO Office|To office/i)).toBeNull();
    for (const name of SHOP_NAMES) expect(screen.getAllByText(name, { includeHiddenElements: true })).toHaveLength(2);
    expect(screen.queryByText("Step 3 of 4")).toBeNull();
  });

  it("names the current stage once, whole, at text 2.0 on 320, and keeps the shop wording", async () => {
    await render(<LatestProgressCard order={pickup()} />);
    // 320 dp at 2.0: a 238 dp rail, columns of 55, and "Collected" needs about 80.
    await layRail("Stage 3 of 4: Ready", 238, 80);
    expect(screen.getAllByText("Ready for pickup at the shop").length).toBeGreaterThan(0);
    expect(screen.queryByText(/rider|GRIDGO Office|To office/i)).toBeNull();
    const ready = screen.getAllByText("Ready").filter((node) => node.props.numberOfLines === undefined);
    expect(ready).toHaveLength(1);
    expect(screen.getByText("Step 3 of 4")).toBeTruthy();
    // Every other name is left only as its hidden measuring copy: nothing is drawn cut short.
    for (const name of ["Order", "Printing", "Collected"]) expect(screen.queryByText(name)).toBeNull();
  });
});

// Same finding: with 13 updates and 3 photos the counts squeezed "Full history" to nothing.
it("lets the history counts wrap under the label instead of squeezing it", async () => {
  useOrderSections.setState({ open: { ...ORDER_SECTIONS_FOLDED, history: false } });
  const order = {
    id: "job", state: "completed", fulfillmentMode: "delivery", payments: {},
    timeline: Array.from({ length: 13 }, (_, i) => ({
      at: new Date(Date.UTC(2026, 9, 20 + i)).toISOString(),
      state: i === 12 ? "completed" : "production",
      note: `Step ${i}`,
    })),
    productionProgress: { status: "photos_available", photos: [] },
    packingProgress: { status: "none", photos: [] },
  } as unknown as Order;
  await render(<LatestProgressCard order={order} />);
  const row = screen.getByTestId("history-toggle-text");
  expect(row.props.className).toContain("flex-wrap");
  const label = within(row).getByText("Full history");
  expect(label.props.className).not.toMatch(/\bflex-1\b|\bshrink\b/);
  const counts = within(row).getByText(/updates?$/);
  expect(counts.props.className).toContain("shrink");
});

it("lets the time move under the status chip instead of colliding with it", async () => {
  useOrderSections.setState({ open: { ...ORDER_SECTIONS_FOLDED, history: false } });
  const order = {
    id: "job", state: "completed", fulfillmentMode: "delivery", payments: {},
    timeline: [{ at: "2026-10-27T01:00:00Z", state: "completed", note: "" }],
    productionProgress: null, packingProgress: null,
  } as unknown as Order;
  await render(<LatestProgressCard order={order} />);
  const row = screen.getByTestId("latest-progress-status");
  expect(row.props.className).toContain("flex-wrap");
  const chips = row.props.children[0];
  expect(chips.props.className).not.toMatch(/\bflex-1\b/);
});

// Astra's retest of #684: at text 2.0 on 320, "Order completed" broke mid-word beside the photo.
describe("the latest photo beside the headline", () => {
  const AT = "2026-10-27T01:00:00Z";
  const withPhoto = {
    id: "ord_b221f4541c63", state: "completed", fulfillmentMode: "delivery", payments: {},
    timeline: [{ at: "2026-10-26T08:00:00Z", state: "production", note: "" }, { at: AT, state: "completed", note: "" }],
    productionProgress: null,
    packingProgress: {
      status: "photos_available",
      photos: [{
        fileId: "packed", contentType: "image/jpeg", at: "2026-10-27T00:59:00Z",
        downloadUrl: "https://storage.test/packed.jpg",
        downloadUrlExpiresAt: new Date(Date.now() + 300000).toISOString(),
      }],
    },
  } as unknown as Order;

  /** Lays the top out `top` wide, with every headline word `word` wide and the whole `whole`. */
  async function lay(top: number, word: number, whole: number) {
    await fireEvent(screen.getByTestId("latest-progress-top"), "layout", layout(top));
    const hidden = { includeHiddenElements: true };
    await fireEvent(screen.getByTestId("latest-progress-headline-measure-whole", hidden), "layout", layout(whole));
    for (const node of screen.getAllByTestId(/^latest-progress-headline-measure-word-/, hidden)) {
      await fireEvent(node, "layout", layout(word));
    }
  }
  const top = () => screen.getByTestId("latest-progress-top");

  beforeEach(() => useOrderSections.setState({ open: { ...ORDER_SECTIONS_FOLDED, history: false } }));

  it.each([320, 360])("keeps the production chip whole with a progress photo at text 2.0 on %i dp", async (width) => {
    const order: Order = {
      ...withPhoto,
      state: "production",
      timeline: [{ at: AT, state: "production", note: "In production" }],
      productionProgress: withPhoto.packingProgress,
      packingProgress: null,
    };
    await render(<LatestProgressCard order={order} />);
    expect(screen.getAllByText("In production")).toHaveLength(1);
    expect(within(top()).getByTestId("latest-progress-photo")).toBeTruthy();

    // At 2x the 140 dp label plus the icon, gap, padding and border needs 185 dp.
    await lay(width - 66, 115, 140);
    expect(top().props.className.includes("flex-row")).toBe(width === 360);
    // A wider font must also be able to move the photo below on 360.
    await lay(width - 66, 150, 175);
    expect(top().props.className).not.toContain("flex-row");
    await lay(width - 66, 58, 70); // Back to 1x.
    expect(top().props.className).toContain("flex-row");
  });

  it("goes under the headline at text 2.0 on 320, where a word would not fit beside it", async () => {
    await render(<LatestProgressCard order={withPhoto} />);
    // 320 at 2.0: a 256 dp top leaves 164 beside the photo; "Completed" needs about 200.
    await lay(256, 200, 200);
    expect(top().props.className).not.toContain("flex-row");
    expect(within(top()).getByTestId("latest-progress-photo")).toBeTruthy();
    const headline = screen.getAllByText("Completed").filter((node) => String(node.props.className).includes("text-h3"));
    expect(headline).toHaveLength(1);
  });

  it("stays beside the headline at text 1.0 on 360 and 320, and at text 2.0 on 360 when the words fit", async () => {
    await render(<LatestProgressCard order={withPhoto} />);
    await lay(296, 100, 100); // 360 at 1.0
    expect(top().props.className).toContain("flex-row");
    await lay(256, 100, 100); // 320 at 1.0
    expect(top().props.className).toContain("flex-row");
    await lay(296, 190, 190); // 360 at 2.0: 204 beside the photo
    expect(top().props.className).toContain("flex-row");
  });
});
