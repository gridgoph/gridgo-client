import { fireEvent, render, screen } from "@testing-library/react-native";
import { Text } from "react-native";

import { amountRoomBesideQr, QrAmountCard } from "@/components/express/QrAmountCard";

// dev-client-layout-20261218 and its review: beside the QR at 320 wide and text 2.0 "₱43.50" broke,
// and a one-line amount scaled to fit ends in "…" in a browser. The amount is never cut: when it
// does not fit beside the QR, the words move under it.
const layout = (testID: string, width: number) =>
  fireEvent(screen.getByTestId(testID, { includeHiddenElements: true }), "layout", { nativeEvent: { layout: { x: 0, y: 0, width, height: 40 } } });

const card = () => (
  <QrAmountCard amount="₱1,250.50" qr={<Text>QR</Text>}>
    <Text>Any bank or e-wallet app</Text>
  </QrAmountCard>
);

it("leaves the room beside a 104pt QR in a padded card", () => {
  expect(amountRoomBesideQr(328)).toBe(328 - 24 - 104 - 12);
});

it("keeps the amount beside the QR while it fits, whole and on no line limit", async () => {
  await render(card());
  await layout("qr-amount-card", 328);
  await layout("qr-amount-measure", 150);
  expect(screen.getByTestId("qr-amount-card").props.className).toContain("flex-row");
  const amount = screen.getByText("₱1,250.50");
  expect(amount.props.numberOfLines).toBeUndefined();
  expect(amount.props.adjustsFontSizeToFit).toBeUndefined();
});

it("moves the words under the QR when the amount does not fit beside it", async () => {
  await render(card());
  await layout("qr-amount-card", 288);
  await layout("qr-amount-measure", 220);
  expect(screen.getByTestId("qr-amount-card").props.className).not.toContain("flex-row");
  expect(screen.getByText("₱1,250.50").props.numberOfLines).toBeUndefined();
});
