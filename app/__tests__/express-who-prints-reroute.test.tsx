import { fireEvent, screen, waitFor } from "@testing-library/react-native";

import { PrinterStep } from "@/components/express/PrinterStep";
import * as api from "@/lib/api";
import type { ExpressShop } from "@/lib/api";
import { useExpress } from "@/store/express";
import { renderScreen } from "@/test/renderScreen";
import { printerCard, printersRead, seedWhoPrints } from "@/test/whoPrintsFixtures";

jest.mock("expo-router", () => ({ useRouter: () => ({ push: jest.fn(), back: jest.fn(), replace: jest.fn() }) }));
jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  listAddresses: jest.fn(async () => []),
  rerouteExpress: jest.fn(),
}));

// DCF1099B on the 1A336F51 map: "Pick a shop myself" sends the waiting request
// to the tapped printer through the reroute route — no new order, no Pay step.
it("a waiting request's Send order reroutes to the tapped printer at its card's total", async () => {
  jest.mocked(api.rerouteExpress).mockResolvedValue({ orderId: "order_2" } as never);
  const shop = printerCard({
    supplierId: "shop_b",
    name: "Sample Print Hub",
    price: { totalMinor: 4350, printedPages: 12, perPageMinor: 300, perPageMixed: false },
    quote: { clientItemSubtotalMinor: 4350, totalMinor: 4350 } as ExpressShop["quote"],
  });
  const read = printersRead([shop]);
  seedWhoPrints({ fulfilment: "pickup", printers: read, shops: read.shops, rerouteFor: { orderId: "order_1", requestId: "order_1" } });
  await renderScreen(<PrinterStep />);
  // The order's own way of getting it is fixed while rerouting.
  expect(screen.getByLabelText("Pick up")).toBeTruthy();
  fireEvent(screen.getByTestId("printer-map"), "message", { nativeEvent: { data: JSON.stringify({ type: "printer", id: "shop_b" }) } });
  fireEvent.press(await screen.findByRole("button", { name: "Send order" }));
  await waitFor(() =>
    expect(api.rerouteExpress).toHaveBeenCalledWith("order_1", { action: "pick", supplierId: "shop_b", expectedTotalMinor: 4350 }),
  );
  expect(useExpress.getState().step).not.toBe("pay");
});
