import { fireEvent, screen, within } from "@testing-library/react-native";

import OrderDetailScreen from "@/app/order/[id]";
import type { Order } from "@/lib/api";
import { useOrderSections } from "@/store/orderSections";
import { EXPRESS_PICKUPS, readyPickup } from "@/test/pickupRouteFixtures";
import { renderScreen } from "@/test/renderScreen";

jest.mock("expo-router", () => ({
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: () => true }),
  Stack: { Screen: () => null },
  useLocalSearchParams: () => ({ id: "order_1", full: "1" }),
  useFocusEffect: (effect: () => void) => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { useEffect } = require("react");
    useEffect(effect, [effect]);
  },
}));
jest.mock("expo-document-picker", () => ({ getDocumentAsync: jest.fn() }));
// eslint-disable-next-line @typescript-eslint/no-require-imports
jest.mock("@/lib/api", () => require("@/test/orderScreenMocks").orderScreenApiMock());

// eslint-disable-next-line @typescript-eslint/no-require-imports
const api = require("@/lib/api");

async function openWithHistory(order: Order) {
  useOrderSections.setState((state) => ({ open: { ...state.open, history: true, specifications: true } }));
  api.listOrderRefunds.mockResolvedValue([]);
  api.getOrder.mockResolvedValue(order);
  await renderScreen(<OrderDetailScreen />);
  await screen.findByText(order.title ?? "Full history", { exact: false }).catch(() => null);
  return screen.findByText("Hide full history");
}

/** The progress card's stage rail; it sits inside the card's one accessible button. */
function rail() {
  return screen.getAllByLabelText(/^Stage \d of 4: /, { includeHiddenElements: true })[0];
}

/** Every text on the screen, for the words that must never appear. */
function allText(): string {
  return screen
    .getAllByText(/.+/, { includeHiddenElements: true })
    .map((node) => String([node.props.children].flat().join("")))
    .join("\n");
}

describe.each(EXPRESS_PICKUPS)("a ready Express pickup paid by %s", (_name, build) => {
  it("says the client collects at the shop: no rider, no office", async () => {
    await openWithHistory(build());

    expect(screen.getAllByText("Ready for pickup at the shop").length).toBeGreaterThan(0);
    const text = allText();
    expect(text).not.toMatch(/rider pickup|waiting for a rider|bring it to the office|GRIDGO Office|To office/i);

    // The stage rail is the shop's own: ready there, then collected there.
    expect(rail().props.accessibilityLabel).toBe("Stage 3 of 4: Ready");
    expect(within(rail()).getAllByText("Collected", { includeHiddenElements: true }).length).toBeGreaterThan(0);
    // ...and Specifications names the shop as where to collect it.
    await fireEvent.press(await screen.findByRole("tab", { name: "Details" }));
    expect(screen.getByText("Bajada Print Hub")).toBeTruthy();
  });
});

describe("routes that keep their wording", () => {
  it("a GRIDGO Office pickup still waits for a rider to bring it to the office", async () => {
    const office = readyPickup({}, { orderType: undefined, expressOrder: undefined, paymentStatus: "paid" } as Partial<Order>);
    await openWithHistory(office);

    expect(screen.getAllByText("Ready for rider pickup").length).toBeGreaterThan(0);
    expect(screen.getByText("The job is packed and waiting for a rider to bring it to the office.")).toBeTruthy();
    expect(rail().props.accessibilityLabel).toBe("Stage 3 of 4: To office");
    await fireEvent.press(await screen.findByRole("tab", { name: "Details" }));
    expect(screen.getByText("GRIDGO Office")).toBeTruthy();
  });

  it("a delivery still waits for a rider", async () => {
    const delivery = readyPickup({}, {
      orderType: undefined,
      expressOrder: undefined,
      fulfillmentMode: "delivery",
      paymentStatus: "paid",
    } as Partial<Order>);
    await openWithHistory(delivery);

    expect(screen.getAllByText("Ready for rider pickup").length).toBeGreaterThan(0);
    expect(screen.getByText("The job is packed and waiting for a rider.")).toBeTruthy();
    expect(rail().props.accessibilityLabel).toBe("Stage 3 of 4: Dispatch");
  });
});
