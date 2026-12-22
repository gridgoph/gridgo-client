import { screen } from "@testing-library/react-native";

import OrderDetailScreen from "@/app/order/[id]";
import { useOrderSections } from "@/store/orderSections";
import { renderScreen } from "@/test/renderScreen";
import { qaBlockedOrder } from "@/test/voucherCashBlockedFixtures";

jest.mock("expo-router", () => ({
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: () => true }),
  Stack: { Screen: () => null },
  useLocalSearchParams: () => ({ id: "order_9f3a1c27b4e8", full: "1" }),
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

const className = (node: { props: { className?: unknown } } | null | undefined) => String(node?.props.className ?? "");

// QA dev-voucherhistory-20261218 at text 2.0 with a regular 12-hex reference: at 360 dp
// "Receipt" was partly cut off and at 320 dp mostly missing, and the stage rail's "To office"
// read "To offi…" (that rail is covered in components/__tests__/OrderStageRail.test.tsx). The
// reference and its actions wrap onto two lines.
it("lets the reference and Receipt share a wrapping row", async () => {
  useOrderSections.setState((state) => ({ open: { ...state.open, history: false } }));
  api.listOrderRefunds.mockResolvedValue([]);
  // The reference is a regular 12-hex one.
  api.getOrder.mockResolvedValue(
    qaBlockedOrder({ overrides: { id: "order_9f3a1c27b4e8", orderType: undefined, expressOrder: undefined, voucherCashBlocked: undefined } as never }),
  );
  await renderScreen(<OrderDetailScreen />);

  await screen.findByTestId("order-receipt");
  const actions = screen.getByTestId("order-heading-actions");
  const row = screen.getByTestId("order-heading-row");
  expect(className(actions)).toMatch(/\bflex-wrap\b/);
  expect(className(row)).toMatch(/\bflex-row\b/);
  expect(className(row)).toMatch(/\bflex-wrap\b/);
  expect(screen.getByText("Receipt").props.numberOfLines).toBeUndefined();
});
