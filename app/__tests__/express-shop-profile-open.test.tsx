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

// 82A2F879, 2–4 and 7: See shop opens the profile on Services, with the verified mark, Open till and Ask this shop.
it("See shop opens the open shop's profile on Services", async () => {
  setShopProfileSwitch(true);
  jest.mocked(api.getShopProfile).mockResolvedValue(profileOf());
  seedMap();
  await renderScreen(<PrinterStep />);
  tapPin("shop_b");
  fireEvent.press(await screen.findByRole("button", { name: "See shop, Sample Print Hub" }));
  expect(await screen.findByTestId("shop-profile-services")).toBeTruthy();
  expect(screen.getByTestId("shop-profile-verified")).toBeTruthy();
  expect(screen.getByText("4.8 (32)")).toBeTruthy();
  expect(screen.getByText("Open till 8 PM")).toBeTruthy();
  expect(screen.queryByTestId("shop-profile-hours")).toBeNull();
  expect(screen.getByRole("tab", { name: "Services", selected: true })).toBeTruthy();
  expect(screen.getByLabelText("Mon–Sat 8 AM–5 PM")).toBeTruthy();
  expect(screen.getByLabelText("Pick up or delivery")).toBeTruthy();
  expect(screen.getByLabelText("PDF, Canva")).toBeTruthy();
  expect(screen.getByLabelText("Document printing, Express, from ₱3, per page")).toBeTruthy();
  expect(screen.getByLabelText("Flyers, from ₱480, per pack of 100")).toBeTruthy();
  expect(screen.getByLabelText("Your job: Documents A4 · 12 pages, ₱43.50 est.")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Ask this shop. Send your request" })).toBeTruthy();
  expect(api.getShopProfile).toHaveBeenCalledTimes(1);
});
