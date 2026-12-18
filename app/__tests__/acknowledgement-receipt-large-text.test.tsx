import { screen } from "@testing-library/react-native";

import AcknowledgementReceiptScreen from "@/app/order/acknowledgement-receipt";
import { issuedReceipt } from "@/test/acknowledgementReceiptFixtures";
import { completedOrder } from "@/test/receivedOrder";
import { renderScreen } from "@/test/renderScreen";

jest.mock("expo-router", () => ({
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), back: jest.fn() }),
  useLocalSearchParams: () => ({ orderId: "ord_refund_1" }),
  useFocusEffect: (effect: () => void) => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { useEffect } = require("react");
    useEffect(effect, [effect]);
  },
}));
jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  getAcknowledgementReceipt: jest.fn(),
  getOrder: jest.fn(),
}));

// eslint-disable-next-line @typescript-eslint/no-require-imports
const api = require("@/lib/api");

const classes = (node: { props: { className?: string } } | null | undefined) => (node?.props.className ?? "").split(" ");

/*
  Review of gridgo-client#687, 320dp and 360dp at text 2.0: the receipt's rows kept their
  label on one unshrinking line beside a value with no room, so "AR-0000000001" broke and
  clipped at the card edge, "REFUND_1" lost "_1", and "Rounding adjustment" or "Organization
  discount" pushed the peso figure off the row. Jest cannot measure a 320dp layout, so this
  pins the layout that fixes it: every row may wrap, its label may wrap, and its value never
  shrinks, so a value that does not fit drops under its label in one piece. At 1.0 the row
  still fits on one line, as before.
*/
it("keeps every fact, amount and payment value whole at large text", async () => {
  api.getOrder.mockResolvedValue(completedOrder());
  api.getAcknowledgementReceipt.mockResolvedValue(
    issuedReceipt({
      organizationDiscountMinor: 2500,
      voucherDiscountMinor: 1000,
      payments: [
        { code: "initial", type: "digital", method: "gcash", reference: "GC-2026-0001-7788", amountMinor: 10000, amountReceivedMinor: null, changeMinor: null },
        { code: "final_cash", type: "cash", method: "cash", reference: null, amountMinor: 2511, amountReceivedMinor: 3000, changeMinor: 489 },
      ],
    }),
  );
  await renderScreen(<AcknowledgementReceiptScreen />);

  const rows: [string, string][] = [
    ["AR number", "AR-0000000001"],
    ["Order number", "REFUND_1"],
    ["Date issued", "21 Oct 2026, 9:00 AM"],
    ["Issued to", "Maria Santos"],
    ["Delivery fee", "₱50.00"],
    ["Rounding adjustment", "−₱0.01"],
    ["Organization discount", "−₱25.00"],
    ["Voucher discount", "−₱10.00"],
    ["Reference", "GC-2026-0001-7788"],
    ["Amount received", "₱30.00"],
    ["Change", "₱4.89"],
  ];
  expect(await screen.findByText("AR-0000000001")).toBeTruthy();
  for (const [label, value] of rows) {
    const labelText = screen.getAllByText(label)[0];
    const row = labelText.parent;
    expect([label, classes(row)]).toEqual([label, expect.arrayContaining(["flex-wrap"])]);
    expect([label, classes(labelText)]).toEqual([label, expect.arrayContaining(["shrink"])]);
    const valueText = screen.getAllByText(value).find((node) => node.parent === row);
    expect([label, Boolean(valueText)]).toEqual([label, true]);
    expect([label, classes(valueText)]).toEqual([label, expect.not.arrayContaining(["shrink"])]);
  }
});
