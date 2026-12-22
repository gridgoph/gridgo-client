import { fireEvent, screen } from "@testing-library/react-native";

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

// 82A2F879, 1: tapping a shop shows three of its own photos, one review and See shop, from one read.
it("the open shop's sheet shows three photos, one review and See shop, from one read", async () => {
  setShopProfileSwitch(true);
  jest.mocked(api.getShopProfile).mockResolvedValue(profileOf());
  seedMap();
  await renderScreen(<PrinterStep />);
  expect(api.getShopProfile).not.toHaveBeenCalled();
  tapPin("shop_b");
  expect(await screen.findByTestId("shop-sheet-preview")).toBeTruthy();
  expect(screen.getByLabelText("Grand opening flyer. See it full size")).toBeTruthy();
  expect(screen.getByLabelText("Tri-fold brochure. See it full size")).toBeTruthy();
  expect(screen.getByLabelText("Menu flyer. See it full size")).toBeTruthy();
  // The fourth photo waits for Their work.
  expect(screen.queryByLabelText("Shop front. See it full size")).toBeNull();
  expect(screen.getByText("“Clean print, ready early.”")).toBeTruthy();
  expect(screen.getByText(/ · Mara$/)).toBeTruthy();
  expect(screen.queryByText(/Mara D\./)).toBeNull();
  expect(screen.getByRole("button", { name: "See shop, Sample Print Hub" })).toBeTruthy();
  // Today's card is still the sheet: Send is where it was.
  expect(screen.getByRole("button", { name: "Review order" })).toBeTruthy();
  expect(api.getShopProfile).toHaveBeenCalledTimes(1);
  expect(api.getShopProfile).toHaveBeenCalledWith("shop_b");
});
