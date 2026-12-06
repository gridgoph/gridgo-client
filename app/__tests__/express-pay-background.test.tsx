import { screen } from "@testing-library/react-native";
import { AppState } from "react-native";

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

beforeEach(() => {
  seedRequest();
  setServiceFeeSwitch(true);
  setPriceLowering(true);
});

// Review of #558, finding 3: a phone in a pocket never starts paying, even on the client's own entry.
it("does not start paying while the app is in the background", async () => {
  // jest-expo mocks currentState as a function; the app reads the value React Native sets.
  const original = Object.getOwnPropertyDescriptor(AppState, "currentState");
  Object.defineProperty(AppState, "currentState", { value: "background", configurable: true });
  await renderScreen(
    <AcceptFirstScreen order={acceptedOrder([QR_OPTION])} previous={null} now={FIXED_NOW} onResult={jest.fn()} onShowOrder={jest.fn()} openReceipt />,
  );
  expect(await screen.findByTestId("pay-starting")).toBeTruthy();
  expect(api.startExpressPayment).not.toHaveBeenCalled();
  expect(screen.queryByText("Pay GRIDGO")).toBeNull();
  if (original) Object.defineProperty(AppState, "currentState", original);
});
