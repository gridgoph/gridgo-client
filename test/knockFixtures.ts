import { fireEvent, screen } from "@testing-library/react-native";

import type { ExpressCardKnock, ExpressKnock, ExpressShop } from "@/lib/api";
import type { KnockRecord } from "@/lib/knock";
import { expressFlow } from "@/store/express";
import { useExpressKnock } from "@/store/expressKnock";
import { printerCard, printersRead, seedWhoPrints } from "@/test/whoPrintsFixtures";

/** Tomorrow 8:00 AM in Davao: always in the future, and named by its weekday on the card. */
export function tomorrow8am(): string {
  const davao = new Date(Date.now() + 8 * 3_600_000);
  return new Date(Date.UTC(davao.getUTCFullYear(), davao.getUTCMonth(), davao.getUTCDate() + 1, 0, 0, 0)).toISOString();
}

/** "Opens Sun 8:00 AM": what the card says for `tomorrow8am()`. */
export function opensWords(): string {
  const day = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][new Date(Date.parse(tomorrow8am()) + 8 * 3_600_000).getUTCDay()];
  return `Opens ${day} 8:00 AM`;
}

export const minutesFromNow = (n: number) => new Date(Date.now() + n * 60_000).toISOString();

/** A shop closed by its hours, as Knock's closed-card facts (S7) draw it. */
export const KNOCKABLE: ExpressCardKnock = { canKnock: true, reason: null, id: null, status: null, expiresAt: null, nextKnockAt: null, knocksLeftToday: 3 };

export function knockCard(knock: ExpressCardKnock | null = KNOCKABLE, overrides: Partial<ExpressShop> = {}): ExpressShop {
  return printerCard({
    supplierId: "dara",
    name: "Dara Blueprint",
    distanceMeters: 8200,
    location: { lat: 7.075, lng: 125.615 },
    catalogItemIds: [],
    isOpenNow: false,
    openStatus: "closed",
    selectable: false,
    expressAvailable: false,
    unavailableReason: "closed_now",
    nextOpeningAt: tomorrow8am(),
    quote: null,
    price: null,
    readyAt: null,
    ...(knock ? { knock } : {}),
    ...overrides,
  });
}

export function waitingKnock(overrides: Partial<ExpressKnock> = {}): ExpressKnock {
  return {
    id: "knk_1",
    supplierId: "dara",
    shopName: "Dara Blueprint",
    status: "waiting",
    job: { productType: "plans", fulfillmentMode: "pickup", items: [{ paper: "a1", colour: "bw", planType: "whiteprint", quantity: 2 }] },
    distanceMeters: 8200,
    createdAt: minutesFromNow(-1.5),
    expiresAt: minutesFromNow(13.5),
    answeredAt: null,
    ...overrides,
  };
}

/** "Who prints it?" with one open shop and the closed shop, on Pick up. */
export function seedKnockMap(card: ExpressShop = knockCard(), record: KnockRecord | null = null) {
  const open = printerCard({ supplierId: "near", name: "Near Print", distanceMeters: 400 });
  seedWhoPrints({ fulfilment: "pickup", printers: printersRead([open, card]), shops: [open] });
  useExpressKnock.setState({
    flow: expressFlow(),
    records: record ? { [card.supplierId]: record } : {},
    errors: {},
    hiddenOn: {},
    refusals: {},
    sending: null,
    opened: {},
    requested: null,
  });
}

/** Taps the closed shop's pin, which opens its card. */
export async function openKnockCard(supplierId = "dara") {
  await fireEvent(screen.getByTestId("printer-map"), "message", {
    nativeEvent: { data: JSON.stringify({ type: "printer", id: supplierId }) },
  });
}
