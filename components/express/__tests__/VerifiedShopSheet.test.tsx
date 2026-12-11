import { fireEvent, screen, waitFor } from "@testing-library/react-native";

import { ShopCard } from "@/components/express/PrinterCard";
import { renderScreen } from "@/test/renderScreen";
import { printerCard } from "@/test/whoPrintsFixtures";

describe("Verified shop explainer (gridgo-api#597)", () => {
  it("opens from 'Verified shop' with exact copy and closes on 'Got it'", async () => {
    await renderScreen(
      <ShopCard
        card={printerCard({ name: "Sample Verified Hub", verificationLevel: "verified", topShop: false, topShopBadge: null })}
        fulfilment="pickup"
        shopPrices={false}
        onSend={jest.fn()}
        onClose={jest.fn()}
      />,
    );

    await fireEvent.press(screen.getByRole("button", { name: "Verified shop. What Verified means" }));
    expect(await screen.findByText("Approved by GRIDGO's team")).toBeTruthy();
    expect(screen.getByText("Rated by GRIDGO clients")).toBeTruthy();
    expect(screen.getByText("Your payment is held by GRIDGO until you get your prints")).toBeTruthy();
    expect(screen.getByText("Shops without the blue tick are new on GRIDGO and still being reviewed")).toBeTruthy();
    expect(screen.getAllByText("Sample Verified Hub").length).toBeGreaterThanOrEqual(2);
    expect(screen.getByRole("button", { name: "Got it" })).toBeTruthy();

    await fireEvent.press(screen.getByRole("button", { name: "Got it" }));
    await waitFor(() => expect(screen.queryByText("Approved by GRIDGO's team")).toBeNull());
  });

  it("does not show the explainer trigger on an unverified shop", async () => {
    await renderScreen(
      <ShopCard
        card={printerCard({ name: "Sample New Shop", verificationLevel: "starter", verified: false, topShop: false, topShopBadge: null })}
        fulfilment="pickup"
        shopPrices={false}
        onSend={jest.fn()}
        onClose={jest.fn()}
      />,
    );

    expect(screen.getByText("Shop")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /What Verified means/i })).toBeNull();
  });
});
