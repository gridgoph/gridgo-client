import { fireEvent, screen } from "@testing-library/react-native";

import { PrinterStep } from "@/components/express/PrinterStep";
import { REGULAR_WAIT_ASK } from "@/lib/howSoon";
import { useExpress } from "@/store/express";
import { renderScreen } from "@/test/renderScreen";
import { printerCard, printersRead, seedWhoPrints } from "@/test/whoPrintsFixtures";

const mockReplace = jest.fn();
jest.mock("expo-router", () => ({
  useRouter: () => ({ push: jest.fn(), back: jest.fn(), dismissTo: jest.fn(), dismiss: jest.fn(), replace: mockReplace }),
}));
jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  listAddresses: jest.fn(async () => []),
  discardExpressDraft: jest.fn(async () => undefined),
}));

// Review of #564, finding 2: an Ask still out at a shop must not be left
// behind by starting a regular order on top of it.
it("holds Order the regular way while an Ask is out at a shop, and says why", async () => {
  const off = printerCard({ supplierId: "off", expressAvailable: false, unavailableReason: "product_not_offered", selectable: false });
  seedWhoPrints({ fulfilment: "pickup", printers: printersRead([off]), shops: [] });
  useExpress.setState({ asking: "shop_2" });
  await renderScreen(<PrinterStep />);

  const button = screen.getByRole("button", { name: "Order the regular way" });
  expect(button.props.accessibilityState).toMatchObject({ disabled: true });
  expect(screen.getByText(REGULAR_WAIT_ASK)).toBeTruthy();
  await fireEvent.press(button);
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(mockReplace).not.toHaveBeenCalled();
  expect(useExpress.getState().leaving).toBe(false);
});
