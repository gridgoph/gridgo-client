import { render, screen } from "@testing-library/react-native";

import { OrderCard } from "@/components/OrderCard";
import { blockedOrder } from "@/test/voucherCashBlockedFixtures";

// Astra, 18 Dec: the Orders row of a ready order that cannot be paid in cash read "Ready for pickup".
it("says the order cannot be paid in cash instead of Ready for pickup or cash due", async () => {
  await render(<OrderCard order={blockedOrder({ pin: true })} onPress={() => undefined} />);
  expect(screen.getByText("Cannot be paid in cash")).toBeTruthy();
  expect(screen.getByText("Do not go to the shop to pay. GRIDGO will contact you.")).toBeTruthy();
  expect(screen.getByText("Nothing to pay now")).toBeTruthy();
  expect(screen.queryByText("Ready for pickup")).toBeNull();
  expect(screen.queryByText("Cash not paid yet")).toBeNull();
  expect(screen.queryByText(/^Ready/)).toBeNull();
});
