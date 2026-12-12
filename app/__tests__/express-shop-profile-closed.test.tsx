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

// 82A2F879, 2–3 and Image 2: a closed pin opens the profile on Their work, with the hours row and never "can't take Express".
it("a closed pin opens the profile on Their work with its hours", async () => {
  setShopProfileSwitch(true);
  jest.mocked(api.getShopProfile).mockResolvedValue(closedProfileOf());
  seedMap();
  await renderScreen(<PrinterStep />);
  tapPin("shop_closed");
  expect(await screen.findByTestId("shop-profile-work")).toBeTruthy();
  expect(screen.getByRole("tab", { name: "Their work", selected: true })).toBeTruthy();
  expect(screen.getByText("Closed today · Opens Mon, Jan 5, 8:00 AM")).toBeTruthy();
  expect(screen.getByText("Hours: Mon–Sat, 8:00 AM–5:00 PM")).toBeTruthy();
  expect(screen.queryByText(/Express/)).toBeNull();
  expect(screen.queryByText(/can't take|Not taking/i)).toBeNull();
  // Unverified and under five reviews: no mark, no stars.
  expect(screen.queryByTestId("shop-profile-verified")).toBeNull();
  expect(screen.queryByText(/\(\d+\)/)).toBeNull();
  expect(screen.getByRole("button", { name: "All", selected: true })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Flyers" })).toBeTruthy();
  expect(screen.getByLabelText("Shop front. See it full size")).toBeTruthy();
  expect(screen.getByText("“Sharp lines, true to scale.”")).toBeTruthy();
  expect(screen.getByText(/ · Carlo$/)).toBeTruthy();
  expect(screen.getByRole("button", { name: "Order the regular way" })).toBeTruthy();
  expect(screen.queryByRole("button", { name: /Ask this shop|Send order/ })).toBeNull();
});
