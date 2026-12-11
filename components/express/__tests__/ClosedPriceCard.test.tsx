import { fireEvent, render, screen } from "@testing-library/react-native";
import { StyleSheet } from "react-native";

import { ClosedPriceCard } from "@/components/express/PrinterCard";
import type { ExpressShop } from "@/lib/api";
import { printerCard } from "@/test/whoPrintsFixtures";

const FUTURE_MON = "2099-01-05T00:00:00.000Z"; // Mon 8:00 AM Manila (always in the future)

function closedShop(overrides: Partial<ExpressShop> = {}): ExpressShop {
  return printerCard({
    supplierId: "shop_closed_1",
    name: "Sample Print Hub",
    distanceMeters: 240,
    walkingTimeMinutes: 3,
    jobsAhead: 2,
    readyAt: "2099-01-05T00:15:00.000Z",
    isOpenNow: false,
    openStatus: "closed",
    selectable: false,
    expressAvailable: false,
    unavailableReason: "closed_hours",
    closedPrice: true,
    nextOpeningAt: FUTURE_MON,
    verificationLevel: "verified",
    logo: { fileId: "logo_1", downloadUrl: "https://example.com/logo.png" },
    price: { totalMinor: 4350, printedPages: 12, perPageMinor: 300, perPageMixed: false },
    quote: { clientItemSubtotalMinor: 4350, totalMinor: 4350, printingMinor: 3600, gridgoFeeMinor: 750 } as ExpressShop["quote"],
    ...overrides,
  });
}

describe("ClosedPriceCard (gridgo-api#597)", () => {
  it("shows greyscale logo, opening time with moon, grey price, 'You can order when it opens', and 'Order the regular way'", async () => {
    const onRegular = jest.fn();
    await render(
      <ClosedPriceCard
        card={closedShop()}
        fulfilment="pickup"
        shopPrices={false}
        onRegular={onRegular}
        onClose={jest.fn()}
      />,
    );

    expect(screen.getByText("Sample Print Hub")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Verified shop. What Verified means" })).toBeTruthy();
    // Distance + walk time stay; "in line" and ready time are hidden while closed.
    expect(screen.getByText("250 m · 3 min walk")).toBeTruthy();
    expect(screen.queryByText(/in line|ready in/i)).toBeNull();
    // Opening row + grey total + per-page + no-Knock line.
    expect(screen.getByText(/^Closed today · Opens Mon, Jan 5, 8:00 AM$/)).toBeTruthy();
    expect(screen.getByText("₱43.50")).toBeTruthy();
    expect(screen.getByText(/₱3\/page/)).toBeTruthy();
    expect(screen.getByText("You can order when it opens")).toBeTruthy();
    expect(screen.queryByText(/Same price if the shop says yes/i)).toBeNull();
    expect(screen.queryByRole("button", { name: /Send order|Knock/i })).toBeNull();

    // Logo is rendered in greyscale.
    expect(screen.getByTestId("shop-mark-logo")).toBeTruthy();
    const frame = screen.getByTestId("shop-mark-logo-frame");
    expect(StyleSheet.flatten(frame.props.style)).toMatchObject({ filter: [{ grayscale: 1 }] });

    await fireEvent.press(screen.getByRole("button", { name: "Order the regular way" }));
    expect(onRegular).toHaveBeenCalledTimes(1);
  });

  it("keeps 'Shop' without a Verified explainer button for unverified shops", async () => {
    await render(
      <ClosedPriceCard
        card={closedShop({ verificationLevel: "starter", verified: false, logo: null })}
        fulfilment="pickup"
        shopPrices={false}
        onRegular={jest.fn()}
        onClose={jest.fn()}
      />,
    );

    expect(screen.getByText("Shop")).toBeTruthy();
    expect(screen.queryByText("Verified shop")).toBeNull();
    expect(screen.queryByRole("button", { name: /What Verified means/i })).toBeNull();
  });
});
