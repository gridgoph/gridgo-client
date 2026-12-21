import { render, screen } from "@testing-library/react-native";

import { LatestProgressCard } from "@/components/LatestProgressCard";
import type { Order } from "@/lib/api";
import { historyRows } from "@/lib/orderHistory";
import { PACKED_UPDATE } from "@/lib/packingProgress";
import { ORDER_SECTIONS_FOLDED, useOrderSections } from "@/store/orderSections";

jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  getFileDownloadUrl: jest.fn(),
}));

const AT = "2026-10-27T01:00:00Z";
const order = {
  id: "ord_b221f4541c63",
  state: "completed",
  fulfillmentMode: "delivery",
  payments: {},
  timeline: [
    { at: "2026-10-26T08:00:00Z", state: "production", note: "In production" },
    { at: AT, state: "delivered", note: "Delivered" },
    { at: AT, state: "completed", note: "Completed" },
  ],
  productionProgress: { status: "photos_available", photos: [] },
  packingProgress: {
    status: "photos_available",
    photos: [{
      fileId: "packed", contentType: "image/jpeg", at: AT,
      downloadUrl: "https://storage.test/packed.jpg",
      downloadUrlExpiresAt: new Date(Date.now() + 300000).toISOString(),
    }],
  },
} as unknown as Order;

// Astra, dev-finished-20261218: packing photo and completion at the same second.
it("leads with the order's last step on a tie and keeps the packing photo in the history", async () => {
  useOrderSections.setState({ open: { ...ORDER_SECTIONS_FOLDED, history: false } });
  const last = historyRows(order.timeline, { plainNotes: false, fulfillmentMode: "delivery" }).at(-1)?.title ?? "";
  expect(last).not.toBe(PACKED_UPDATE);
  const view = await render(<LatestProgressCard order={order} />);
  const headline = screen.getAllByText(last).filter((node) => String(node.props.className).includes("text-h3"));
  expect(headline).toHaveLength(1);
  expect(screen.queryByText(PACKED_UPDATE)).toBeNull();
  const button = screen.getByRole("button", { name: /^Latest progress/ });
  expect(screen.getByRole("button", { name: "Full history" })).toBeTruthy();
  expect(button.props.accessibilityLabel).not.toContain(PACKED_UPDATE);
  expect(button.props.accessibilityLabel).toContain(last);
  await view.unmount();

  useOrderSections.setState({ open: { ...ORDER_SECTIONS_FOLDED, history: true } });
  await render(<LatestProgressCard order={order} />);
  expect(screen.getByText(PACKED_UPDATE)).toBeTruthy();
  expect(screen.getByLabelText(/^Open Packing photo/)).toBeTruthy();
});
