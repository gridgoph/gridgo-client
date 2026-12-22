import { readyWords } from "@/lib/printerMap";
import { useExpress } from "@/store/express";
import { useGroupCheckout } from "@/store/groupCheckout";
import { expressShop } from "@/test/docsPageFixtures";
import { groupFixture } from "@/test/expressGroup";

const friday = new Date("2026-12-11T14:00:00+08:00");
const place = { lat: 7.06, lng: 125.6, label: "Home", addressId: "addr_1" };

// Without the opt-in, the afternoon allowance pushes the promise past the cutoff.
function mockShopList(shopFinish: string) {
  return jest.spyOn(global, "fetch").mockImplementation(async (input) => {
    const acceptFirst = new URL(String(input)).searchParams.get("acceptFirst") === "true";
    const readyAt = acceptFirst ? shopFinish : "2026-12-12T00:00:00.000Z";
    return new Response(JSON.stringify({ shops: [expressShop("user_shop_a", readyAt)] }), { status: 200 });
  });
}

afterEach(() => {
  jest.restoreAllMocks();
  useExpress.getState().reset();
  useGroupCheckout.getState().reset();
});

it.each([
  // A full week later, the same weekday is ambiguous without the date.
  ["pickup", "2026-12-18T06:30:00.000Z", "ready Fri, Dec 18, 2:30 PM"],
  // A shop reporting a finish 30 minutes from now.
  ["pickup", "2026-12-11T06:30:00.000Z", "ready in ~30 min"],
  // gridgo-api#649 also allows 30 minutes to accept and pay before 30 minutes of printing.
  ["pickup", "2026-12-11T07:00:00.000Z", "ready 3:00 PM"],
  ["delivery", "2026-12-11T07:00:00.000Z", "ready 3:00 PM"],
] as const)("shows the Friday shop finish for Express %s at %s", async (fulfilment, finish, expected) => {
  const fetch = mockShopList(finish);
  useExpress.setState({ place, fulfilment });
  await useExpress.getState().loadShops();

  const query = new URL(String(fetch.mock.calls[0][0])).searchParams;
  expect(query.get("fulfillmentMode")).toBe(fulfilment);
  expect(query.get("acceptFirst")).toBe("true");
  expect(readyWords(useExpress.getState().shops?.[0].readyAt, friday)).toBe(expected);
});

it("keeps the ordinary Saturday promise for group pickup", async () => {
  const fetch = mockShopList("2026-12-11T07:00:00.000Z");
  await useGroupCheckout.getState().start(groupFixture({ fulfillmentMode: "pickup" }));

  const query = new URL(String(fetch.mock.calls[0][0])).searchParams;
  expect(query.has("acceptFirst")).toBe(false);
  expect(readyWords(useGroupCheckout.getState().shops?.[0].readyAt, friday)).toBe("ready Sat, Dec 12, 8:00 AM");
});
