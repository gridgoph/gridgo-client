import { requestContext } from "@/store/expressRequest";
import { printerCard, printersRead } from "@/test/whoPrintsFixtures";

// Review of gridgo-client#576, follow-up 2: the waiting screen redraws the
// shops from what the client chose from, and needs the minimum they were read with.
it("remembers the Deliver minimum the shops were read with", () => {
  const card = printerCard();
  const place = { lat: 7.07, lng: 125.61, label: "Home", addressId: "addr_1" };
  const read = { ...printersRead([card]), expressDeliveryMinimumMinor: 7550 };
  expect(requestContext({ place, shops: [card], printerSort: "nearest", printers: read })).toEqual({
    place,
    cards: [card],
    sort: "nearest",
    deliveryMinimumMinor: 7550,
  });
  // No read, no amount: never one the app made up.
  expect(requestContext({ place: null, shops: null, printerSort: "nearest", printers: null }).deliveryMinimumMinor).toBeNull();
});
