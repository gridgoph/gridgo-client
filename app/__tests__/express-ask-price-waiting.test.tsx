import { screen } from "@testing-library/react-native";

import { AcceptFirstScreen } from "@/components/express/AcceptFirstScreen";
import type * as api from "@/lib/api";
import { acceptFirstOrder, FIXED_NOW, seedRequest, SHOP_A, SHOP_B } from "@/test/acceptFirstFixtures";
import { renderScreen } from "@/test/renderScreen";
import { setServiceFeeSwitch } from "@/test/serviceFeeSwitch";

jest.mock("expo-router", () => ({
  Stack: { Screen: () => null },
  useRouter: () => ({ push: jest.fn(), replace: jest.fn() }),
}));

// gridgo-api#530 review finding 3: an Ask price picked on a price discussion's
// map is attempt 2. It waits on the shop's minute like the first ask, never
// "Try up to 3 shops", "Pick a shop myself" or a price compared with nothing.
const asked = (attempt: number) =>
  acceptFirstOrder(
    { id: `order_${attempt}`, supplierId: SHOP_B.supplierId, totalMinor: null } as Partial<api.Order>,
    {
      askPrice: true,
      currentSupplierId: SHOP_B.supplierId,
      acceptBy: new Date(FIXED_NOW + 59_000).toISOString(),
      request: { requestId: "order_1", attempt, previousOrderId: attempt > 1 ? "order_1" : null, nextOrderId: null, shopInRound: attempt, shopsPerRound: 3 },
      priceDiscussion: { status: "awaiting_prices", source: "ask_price", offer: null } as never,
    },
  );

beforeEach(() => {
  seedRequest();
  setServiceFeeSwitch(true);
});

it("waits on the asked shop's minute on a second attempt, with no price and no reroute choices", async () => {
  const previous = acceptFirstOrder({ state: "cancelled" });
  await renderScreen(<AcceptFirstScreen order={asked(2)} previous={previous} now={FIXED_NOW} onResult={jest.fn()} onShowOrder={jest.fn()} />);
  expect(screen.getByText(`Asking ${SHOP_B.name} for prices`)).toBeTruthy();
  expect(screen.getByText("Shop is setting its prices")).toBeTruthy();
  expect(screen.queryByText(/Try up to 3 shops/)).toBeNull();
  expect(screen.queryByRole("button", { name: "Pick a shop myself" })).toBeNull();
  expect(screen.queryByText(/cheaper|₱0\.00/)).toBeNull();
  expect(screen.queryByText(SHOP_A.name)).toBeNull();
});
