import { fireEvent, screen } from "@testing-library/react-native";

import { AcceptFirstScreen } from "@/components/express/AcceptFirstScreen";
import type * as api from "@/lib/api";
import { acceptedOrder, FIXED_NOW, QR_OPTION, seedRequest } from "@/test/acceptFirstFixtures";
import { renderScreen } from "@/test/renderScreen";
import { setServiceFeeSwitch } from "@/test/serviceFeeSwitch";

jest.mock("expo-router", () => ({
  Stack: { Screen: () => null },
  useRouter: () => ({ push: jest.fn(), replace: jest.fn() }),
}));

const CASH: api.ExpressPayOption = { method: "cash_at_pickup", available: true, reason: null };

beforeEach(() => {
  seedRequest();
  setServiceFeeSwitch(true);
});
afterEach(() => jest.restoreAllMocks());

// Closing review of gridgo-client#557, 1a, on the other Pay form: through the real payExpress,
// an unreadable 200 on Confirm cash is an unknown result, never "did not go through". One press.
it("an unreadable 200 on Confirm cash says the result is unknown and reads the order", async () => {
  jest.spyOn(global, "fetch").mockResolvedValue(new Response("<html>OK</html>", { status: 200 }));
  const onResult = jest.fn();
  const onRead = jest.fn();
  await renderScreen(
    <AcceptFirstScreen order={acceptedOrder([CASH, QR_OPTION])} previous={null} now={FIXED_NOW} onResult={onResult} onShowOrder={jest.fn()} onRead={onRead} />,
  );
  fireEvent.press(screen.getByRole("button", { name: "Confirm · pay ₱43.50 at pickup" }));
  expect(await screen.findByText("The app could not tell whether GRIDGO got that. Checking your order now.")).toBeTruthy();
  expect(screen.queryByText(/did not go through/)).toBeNull();
  expect(onResult).not.toHaveBeenCalled();
  expect(onRead).toHaveBeenCalled();
});
