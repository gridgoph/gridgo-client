import { screen } from "@testing-library/react-native";

import { AcceptFirstScreen } from "@/components/express/AcceptFirstScreen";
import { PickupPinScreen } from "@/components/express/PickupPinScreens";
import type * as api from "@/lib/api";
import { useExpressRequest } from "@/store/expressRequest";
import { acceptedOrder, MONEY, pinOrder, pinTracker, QR_OPTION, seedRequest, SHOP_A, SHOP_B } from "@/test/acceptFirstFixtures";
import { renderScreen } from "@/test/renderScreen";
import { setServiceFeeSwitch } from "@/test/serviceFeeSwitch";

jest.mock("expo-router", () => ({
  Stack: { Screen: () => null },
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), dismissTo: jest.fn() }),
}));

// Switch-on follow-ups (Confusing 5 & 6): render-only checks.
const RUN_NOW = Date.parse("2026-12-11T00:57:00.000Z"); // 8:57 AM Manila
const STALE_CARD_READY = "2026-12-11T04:21:00.000Z"; // 12:21 PM Manila (pre-Send map snapshot)
const ORDER_PROMISE = "2026-12-11T04:22:00.000Z"; // 12:22 PM Manila (server order ready time)

beforeEach(() => {
  seedRequest();
  setServiceFeeSwitch(false);
  useExpressRequest.setState({
    requests: {
      order_1: {
        place: { lat: 7.07, lng: 125.61, label: "My location", addressId: null },
        cards: [
          {
            ...SHOP_A,
            readyAt: STALE_CARD_READY,
            price: { totalMinor: 2400, printedPages: 20, perPageMinor: 100, perPageMixed: false },
            quote: { totalMinor: 2400, clientItemSubtotalMinor: 2400 } as never,
          },
          SHOP_B,
        ],
        sort: "nearest",
      },
    },
  });
});

it.each([undefined, "fixed"] as const)("shows the lowered total on the map after acceptance (price mode %s)", async (priceMode) => {
  const lowered = acceptedOrder(
    [QR_OPTION],
    {
      priceMode,
      money: { ...MONEY, printingMinor: 1500, gridgoFeeMinor: 500, discountMinor: 75, totalMinor: 1925, printedPages: 20 },
      priceChanges: [
        {
          id: "pc_1",
          at: "2026-12-11T00:55:47.000Z",
          direction: "lowered",
          oldPrintingMinor: 2000,
          newPrintingMinor: 1500,
          perUnitMinor: 75,
          gridgoFeeMinor: 500,
          extrasMinor: 0,
          oldTotalMinor: 2400,
          newTotalMinor: 1925,
        },
      ],
    },
    { totalMinor: 1925, promiseBy: ORDER_PROMISE },
  );
  await renderScreen(<AcceptFirstScreen order={lowered} previous={null} now={RUN_NOW} onResult={jest.fn()} onShowOrder={jest.fn()} />);
  const html = screen.getByTestId("printer-map").props.source.html as string;
  expect(html).toContain("₱19.25");
  expect(html).not.toContain('"₱24"');
});

it("keeps the lowered total (₱19.25) on the Ready for pickup map backdrop too", async () => {
  const ready = pinOrder(
    {
      status: "ready",
      money: { ...MONEY, printingMinor: 1500, gridgoFeeMinor: 500, discountMinor: 75, totalMinor: 1925, printedPages: 20 },
      payment: { method: "qr_ph", release: null, review: null, status: "confirmed", options: null },
    },
    {
      state: "ready_for_dispatch",
      totalMinor: 1925,
      promiseBy: ORDER_PROMISE,
      payments: { initial: { status: "confirmed", amountMinor: 1925, method: "qr_manual" } } as unknown as api.Order["payments"],
      tracker: pinTracker({ status: "ready", readyBy: ORDER_PROMISE }),
    },
  );
  await renderScreen(<PickupPinScreen order={ready} stage="ready" now={RUN_NOW} onResult={jest.fn()} onDetails={jest.fn()} />);
  const html = screen.getByTestId("printer-map").props.source.html as string;
  expect(html).toContain("₱19.25");
  expect(html).not.toContain('"₱24"');
});

it("uses the server order ready time (12:22 PM) on Printing instead of the stale pre-Send map card (12:21 PM)", async () => {
  const printing = acceptedOrder(
    [QR_OPTION],
    {
      status: "printing",
      payment: {
        method: "qr_ph",
        release: { kind: "receipt_under_limit", at: "2026-12-11T00:57:00.000Z" } as never,
        review: null,
        status: "pending_confirmation",
        options: null,
      },
    },
    {
      state: "production",
      promiseBy: ORDER_PROMISE,
      tracker: pinTracker({ readyBy: ORDER_PROMISE }),
    } as Partial<api.Order>,
  );
  await renderScreen(<AcceptFirstScreen order={printing} previous={null} now={RUN_NOW} onResult={jest.fn()} onShowOrder={jest.fn()} />);
  expect(screen.getByText("Ready 12:22 PM · pick up at the counter")).toBeTruthy();
  expect(screen.queryByText(/12:21/)).toBeNull();
});
