import { fireEvent, screen, waitFor } from "@testing-library/react-native";

import { AcceptFirstScreen } from "@/components/express/AcceptFirstScreen";
import * as api from "@/lib/api";
import { acceptFirstOrder, FIXED_NOW, seedRequest } from "@/test/acceptFirstFixtures";
import { printerCard } from "@/test/whoPrintsFixtures";
import { useExpressRequest } from "@/store/expressRequest";
import { renderScreen } from "@/test/renderScreen";
import { setServiceFeeSwitch } from "@/test/serviceFeeSwitch";

jest.mock("expo-router", () => ({
  Stack: { Screen: () => null },
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), dismissTo: jest.fn() }),
}));
jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  cancelExpressRequest: jest.fn(),
  rerouteExpress: jest.fn(),
}));

// The cancel route is its own: the reroute route has no "cancel" action and answers 400.
// The last test presses twice (Cancel, then confirm), so it stays last.

beforeEach(() => {
  seedRequest();
  setServiceFeeSwitch(true);
});

it("asks a home printer as the printer, not by the first word of its label", async () => {
  const home = printerCard({ supplierId: "home_1", name: "Sample Barangay", printerType: "home", location: null, barangay: "Sample Barangay" });
  useExpressRequest.setState({ requests: { order_1: { place: null, cards: [home], sort: "nearby" } } });
  const order = acceptFirstOrder({ supplierId: "home_1" }, { currentSupplierId: "home_1", originalSupplierId: "home_1" });
  await renderScreen(<AcceptFirstScreen order={order} previous={null} now={FIXED_NOW} onResult={jest.fn()} onShowOrder={jest.fn()} />);
  expect(screen.getByText("Asking Home printer")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Message printer" })).toBeTruthy();
});

it("cancels a request that is still retrying through the cancel route", async () => {
  jest.mocked(api.cancelExpressRequest).mockResolvedValue({ orderId: "order_1", state: "cancelled", expressOrder: acceptFirstOrder().expressOrder as api.ExpressOrder });
  const order = acceptFirstOrder(
    {},
    {
      reroute: {
        status: "retrying",
        at: "",
        expiresAt: null,
        nextOrderId: null,
        retryUntil: new Date(FIXED_NOW + 240_000).toISOString(),
        candidate: null,
        searchAway: null,
        options: [],
      },
    },
  );
  await renderScreen(<AcceptFirstScreen order={order} previous={null} now={FIXED_NOW} onResult={jest.fn()} onShowOrder={jest.fn()} />);
  fireEvent.press(screen.getByRole("button", { name: "Cancel" }));
  fireEvent.press(await screen.findByRole("button", { name: "Cancel request" }));
  await waitFor(() => expect(api.cancelExpressRequest).toHaveBeenCalledWith("order_1"));
  expect(api.rerouteExpress).not.toHaveBeenCalled();
});
