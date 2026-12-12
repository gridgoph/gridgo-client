import { fireEvent, screen } from "@testing-library/react-native";

import { PrinterStep } from "@/components/express/PrinterStep";
import * as api from "@/lib/api";
import { renderScreen } from "@/test/renderScreen";
import { closedProfileOf, closedShopCard, openShopCard, setShopProfileSwitch } from "@/test/shopProfileFixtures";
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
}));

function seedMap() {
  const open = openShopCard();
  const closed = closedShopCard();
  const read = printersRead([open, closed]);
  seedWhoPrints({ fulfilment: "pickup", printers: read, shops: [open] });
}

const tapPin = (id: string) =>
  fireEvent(screen.getByTestId("printer-map"), "message", { nativeEvent: { data: JSON.stringify({ type: "printer", id }) } });

// 82A2F879, 6 and CEO decision 3: under five reviews the words, name and order show, never stars, average or count.
it("under five reviews shows the reviews' words without stars", async () => {
  setShopProfileSwitch(true);
  jest.mocked(api.getShopProfile).mockResolvedValue(closedProfileOf());
  seedMap();
  await renderScreen(<PrinterStep />);
  tapPin("shop_closed");
  fireEvent.press(await screen.findByRole("tab", { name: "Reviews" }));
  expect(await screen.findByTestId("shop-profile-reviews")).toBeTruthy();
  expect(screen.getByText("Carlo M.")).toBeTruthy();
  expect(screen.getByText("Sharp lines, true to scale.")).toBeTruthy();
  expect(screen.getByText("Plans")).toBeTruthy();
  expect(screen.getByText("Ana L.")).toBeTruthy();
  expect(screen.queryByLabelText(/out of 5/)).toBeNull();
  expect(screen.queryByTestId("shop-profile-review-summary")).toBeNull();
  expect(screen.queryByText(/reviews$/)).toBeNull();
  expect(api.getShopProfile).toHaveBeenCalledTimes(1);
});
