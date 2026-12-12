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

// 82A2F879, 9: a shop with no photos says so; its reviews tab says "No reviews yet".
it("says No photos yet, then No reviews yet", async () => {
  setShopProfileSwitch(true);
  jest.mocked(api.getShopProfile).mockResolvedValue(
    closedProfileOf({
      work: { photoCount: 0, samplePhotos: [], chips: [], photos: [] },
      reviews: { starsVisible: false, minimumReviewsForStars: 5, summary: null, featuredReview: null, items: [] },
    }),
  );
  seedMap();
  await renderScreen(<PrinterStep />);
  tapPin("shop_closed");
  expect(await screen.findByText("No photos yet")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "All" })).toBeNull();
  fireEvent.press(screen.getByRole("tab", { name: "Reviews" }));
  expect(await screen.findByText("No reviews yet")).toBeTruthy();
});
