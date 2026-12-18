import { screen } from "@testing-library/react-native";

import { OrderSummary } from "@/components/oneOrder/OrderSummary";
import { renderScreen } from "@/test/renderScreen";
import { blockedOrder } from "@/test/voucherCashBlockedFixtures";

jest.mock("expo-router", () => ({ useRouter: () => ({ push: jest.fn() }), Stack: { Screen: () => null } }));

// dev-vouchercash-20261218 failure 2: the summary kept "Ready for pick up" current beside the warning.
it("holds the ready step instead of calling it ready for pick up", async () => {
  await renderScreen(<OrderSummary order={blockedOrder({ pin: true })} request="request_1" />);
  expect(screen.getByTestId("summary-held-ready")).toBeTruthy();
  expect(screen.getByText("On hold")).toBeTruthy();
  expect(screen.queryByText("Ready for pick up")).toBeNull();
  expect(screen.queryByText("Show your code at the counter")).toBeNull();
});
