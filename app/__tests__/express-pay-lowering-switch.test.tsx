import { screen } from "@testing-library/react-native";

import { AcceptFirstScreen } from "@/components/express/AcceptFirstScreen";
import * as api from "@/lib/api";
import { acceptedOrder, FIXED_NOW, QR_OPTION, seedRequest } from "@/test/acceptFirstFixtures";
import { setPriceLowering } from "@/test/payStartFixtures";
import { renderScreen } from "@/test/renderScreen";
import { setServiceFeeSwitch } from "@/test/serviceFeeSwitch";

jest.mock("expo-router", () => ({
  Stack: { Screen: () => null },
  useRouter: () => ({ push: jest.fn(), replace: jest.fn() }),
}));
jest.mock("@/lib/api", () => ({ ...jest.requireActual("@/lib/api"), payExpress: jest.fn() }));

beforeEach(() => {
  seedRequest();
  setServiceFeeSwitch(true);
  setPriceLowering(true);
});

const screenFor = (order: api.Order, openReceipt = false) => (
  <AcceptFirstScreen order={order} previous={null} now={FIXED_NOW} onResult={jest.fn()} onShowOrder={jest.fn()} onRead={jest.fn()} openReceipt={openReceipt} />
);

// Confirmation review of #558, item 3. Render-only tests: none presses, so they share a file.
it("with lowering on, a default QR waits for the client's tap: nothing starts by mounting", async () => {
  await renderScreen(screenFor(acceptedOrder([QR_OPTION])));
  expect(await screen.findByRole("button", { name: "Show QR to pay ₱43.50" })).toBeTruthy();
  expect(screen.queryByText("Pay GRIDGO")).toBeNull();
  expect(api.startExpressPayment).not.toHaveBeenCalled();
});

it("with lowering off, the QR shows as it always did and nothing is started", async () => {
  setPriceLowering(false);
  await renderScreen(screenFor(acceptedOrder([QR_OPTION])));
  expect(await screen.findByText("Pay GRIDGO")).toBeTruthy();
  // The QR plate and, matching it, the breakdown total (7AF18935).
  expect(screen.getAllByText("₱43.50")).toHaveLength(2);
  expect(api.startExpressPayment).not.toHaveBeenCalled();
});

it("an order GRIDGO already holds shows its QR without a tap or a call", async () => {
  const order = acceptedOrder([QR_OPTION]);
  order.expressOrder!.payment!.start = { at: "t", amountMinor: 4350, expiresAt: null };
  await renderScreen(screenFor(order));
  expect(await screen.findByText("Pay GRIDGO")).toBeTruthy();
  expect(api.startExpressPayment).not.toHaveBeenCalled();
});

// Final review of #558, item 3b: only an explicit false is the switched-off flow.
it("settings without the switch are treated as on: the QR waits for the tap", async () => {
  const { usePlatformSettings } = jest.requireActual("@/store/platformSettings") as typeof import("@/store/platformSettings");
  const { expressPriceLoweringEnabled: _drop, ...rest } = usePlatformSettings.getState().settings as api.PlatformSettings;
  usePlatformSettings.setState({ settings: rest as api.PlatformSettings });
  await renderScreen(screenFor(acceptedOrder([QR_OPTION])));
  expect(await screen.findByRole("button", { name: "Show QR to pay ₱43.50" })).toBeTruthy();
  expect(screen.queryByText("Pay GRIDGO")).toBeNull();
});
