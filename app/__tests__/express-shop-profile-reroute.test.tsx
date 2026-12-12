import { fireEvent, screen, within } from "@testing-library/react-native";

import { PrinterStep } from "@/components/express/PrinterStep";
import * as api from "@/lib/api";
import { renderScreen } from "@/test/renderScreen";
import { openShopCard, profileOf, setShopProfileSwitch } from "@/test/shopProfileFixtures";
import { printersRead, seedWhoPrints } from "@/test/whoPrintsFixtures";

jest.mock("expo-router", () => ({
  useRouter: () => ({ push: jest.fn(), back: jest.fn(), dismissTo: jest.fn(), dismiss: jest.fn(), replace: jest.fn() }),
}));
jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  listAddresses: jest.fn(async () => []),
  deadlineDays: jest.fn(async () => ({ days: [] })),
  recordFunnel: jest.fn(async () => undefined),
  discardExpressDraft: jest.fn(async () => undefined),
  getShopProfile: jest.fn(),
  rerouteExpress: jest.fn(),
}));

// Review of #619, F2: a reroute refused from the profile says why, as the card does,
// instead of the button just coming back. Two presses: the only test in this file.
it("shows the reroute refusal above the profile", async () => {
  setShopProfileSwitch(true);
  jest.mocked(api.getShopProfile).mockResolvedValue(profileOf());
  jest.mocked(api.rerouteExpress).mockRejectedValue(new api.ApiError(409, { error: "shop_unavailable" }));
  const shop = openShopCard();
  const read = printersRead([shop]);
  seedWhoPrints({ fulfilment: "pickup", printers: read, shops: read.shops, rerouteFor: { orderId: "order_1", requestId: "order_1" } });
  await renderScreen(<PrinterStep />);
  fireEvent(screen.getByTestId("printer-map"), "message", { nativeEvent: { data: JSON.stringify({ type: "printer", id: "shop_b" }) } });
  fireEvent.press(await screen.findByRole("button", { name: /^See shop/ }));
  const profile = await screen.findByTestId("shop-profile");
  fireEvent.press(within(profile).getByRole("button", { name: "Ask this shop. Send your request" }));
  const alert = await screen.findByRole("alert");
  expect(api.rerouteExpress).toHaveBeenCalledTimes(1);
  expect(alert.props.children).toBeTruthy();
  expect(screen.getByTestId("shop-profile")).toBeTruthy();
});
