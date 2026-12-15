import { screen } from "@testing-library/react-native";

import RefundAccountScreen from "@/app/order/refund-account";
import { getRefund } from "@/lib/api";
import { refund } from "@/test/refundFixtures";
import { renderScreen } from "@/test/renderScreen";

jest.mock("expo-router", () => ({
  useLocalSearchParams: () => ({ refundId: "refund_1" }),
  useRouter: () => ({ back: jest.fn() }),
}));

jest.mock("@/lib/api", () => ({ ...jest.requireActual("@/lib/api"), getRefund: jest.fn() }));

it("asks for a first QR without suggesting Operations has an earlier one", async () => {
  jest.mocked(getRefund).mockResolvedValue(refund({ destination: null }));
  await renderScreen(<RefundAccountScreen />);
  expect(await screen.findByText("Add your receiving account")).toBeTruthy();
  expect(screen.queryByText(/The old QR/)).toBeNull();
});

it("still explains what happens to a QR being replaced", async () => {
  jest.mocked(getRefund).mockResolvedValue(refund());
  await renderScreen(<RefundAccountScreen />);
  expect(await screen.findByText("Change your receiving account")).toBeTruthy();
  expect(screen.getByText(/The old QR is kept on the record/)).toBeTruthy();
});
