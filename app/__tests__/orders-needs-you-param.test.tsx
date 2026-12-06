import { render, screen } from "@testing-library/react-native";
import type { ReactElement } from "react";
import { SafeAreaProvider } from "react-native-safe-area-context";

import OrdersScreen from "@/app/(tabs)/orders";

const mockPush = jest.fn();

jest.mock("expo-router", () => ({
  router: { push: mockPush, replace: jest.fn(), back: jest.fn() },
  useRouter: () => ({ push: mockPush, replace: jest.fn(), back: jest.fn() }),
  useLocalSearchParams: () => ({ filter: "needs_you", at: "1" }),
  useFocusEffect: (effect: () => void) => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { useEffect } = require("react");
    useEffect(effect, [effect]);
  },
}));

jest.mock("@/lib/api", () => {
  const actual = jest.requireActual("@/lib/api");
  return {
    ...actual,
    listOrders: jest.fn(async () =>
      ["client_correction", "client_correction", "production", "production"].map((state, index) => ({
        id: `ord_${index}`,
        title: `Job ${index}`,
        state,
        fulfillmentMode: "delivery",
        createdAt: "2026-09-01T00:00:00Z",
        updatedAt: "2026-09-01T00:00:00Z",
      })),
    ),
    listCatalog: jest.fn(async () => []),
  };
});

function renderInSafeArea(ui: ReactElement) {
  return render(ui, {
    wrapper: ({ children }) => (
      <SafeAreaProvider
        initialMetrics={{
          frame: { x: 0, y: 0, width: 390, height: 844 },
          insets: { top: 47, left: 0, right: 0, bottom: 34 },
        }}
      >
        {children}
      </SafeAreaProvider>
    ),
  });
}

// Review of #555 (B3): Home's "N more jobs need you" lands on those jobs, whatever the tab was left on.
it("opens on the needs-you filter when Home asks for it", async () => {
  await renderInSafeArea(<OrdersScreen />);
  const chip = await screen.findByRole("button", { name: /^Needs you, 2 jobs$/ });
  expect(chip.props.accessibilityState).toMatchObject({ selected: true });
});
