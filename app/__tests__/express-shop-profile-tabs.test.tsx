import { fireEvent, screen, waitFor } from "@testing-library/react-native";

import { PrinterStep } from "@/components/express/PrinterStep";
import * as api from "@/lib/api";
import { renderScreen } from "@/test/renderScreen";
import { closedShopCard, openShopCard, profileOf, setShopProfileSwitch } from "@/test/shopProfileFixtures";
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

// 82A2F879, 10: every tab draws from the one read; Reviews shows the summary from five reviews up.
it("each tab opens without another request", async () => {
  setShopProfileSwitch(true);
  jest.mocked(api.getShopProfile).mockResolvedValue(profileOf());
  seedMap();
  await renderScreen(<PrinterStep />);
  tapPin("shop_b");
  fireEvent.press(await screen.findByRole("button", { name: "See shop, Sample Print Hub" }));
  fireEvent.press(await screen.findByRole("tab", { name: "Their work" }));
  expect(await screen.findByTestId("shop-profile-work")).toBeTruthy();
  expect(screen.getByText("Photos the shop already uploaded to its products. Tap a photo to see it full size.")).toBeTruthy();
  fireEvent.press(screen.getByRole("tab", { name: "Reviews" }));
  expect(await screen.findByTestId("shop-profile-review-summary")).toBeTruthy();
  expect(screen.getByText("32 reviews")).toBeTruthy();
  expect(screen.getAllByLabelText("5 out of 5 stars").length).toBeGreaterThan(0);
  await waitFor(() => expect(api.getShopProfile).toHaveBeenCalledTimes(1));
});
