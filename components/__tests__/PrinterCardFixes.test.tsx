import { fireEvent, render, screen } from "@testing-library/react-native";

import { AskPriceCard, HomeCard, ShopCard } from "@/components/express/PrinterCard";
import type { ExpressShop } from "@/lib/api";
import { EXPRESS_SERVICE_FEE_INCLUDED_LABEL, EXPRESS_SERVICE_FEE_LABEL, SERVICE_FEE_EXPLAINER } from "@/lib/serviceFee";
import { expectNoServiceFee, setServiceFeeSwitch } from "@/test/serviceFeeSwitch";
import { printerCard } from "@/test/whoPrintsFixtures";

const noop = () => undefined;

const FAR_SHOP = printerCard({
  supplierId: "shop_far",
  name: "Sample Print Hub",
  distanceMeters: 5200,
  walkingTimeMinutes: 65,
  jobsAhead: 1,
  readyAt: null,
  price: { totalMinor: 12050, printedPages: 26, perPageMinor: 450, perPageMixed: false },
  quote: {
    clientItemSubtotalMinor: 12050,
    totalMinor: 12050,
    printingMinor: 12000,
    gridgoFeeMinor: 50,
  } as ExpressShop["quote"],
});

// Production keeps Operations' client fee switch off; Express names the fee anyway (7AF18935).
beforeEach(() => setServiceFeeSwitch(false));

describe("Express printer card fixes", () => {
  it("renders the full shop unit price without single-line truncation, hides walk time at 5.2 km, and names no zero fee", async () => {
    const noFee = printerCard({
      ...FAR_SHOP,
      quote: { ...FAR_SHOP.quote, printingMinor: 12050, gridgoFeeMinor: 0 } as ExpressShop["quote"],
    });
    await render(<ShopCard card={noFee} fulfilment="pickup" shopPrices={false} onSend={noop} onClose={noop} />);

    const perPageNode = screen.getByText("₱4.50/page");
    expect(perPageNode).toBeTruthy();
    expect(perPageNode.props.numberOfLines).toBeUndefined();
    expect(screen.getByText("₱120.50")).toBeTruthy();
    expect(screen.getByText("5.2 km · 1 in line")).toBeTruthy();
    expect(screen.queryByText(/min walk/i)).toBeNull();
    expectNoServiceFee(screen);
  });

  it("renders mixed sheet unit price in full without truncation", async () => {
    const mixed = printerCard({
      ...FAR_SHOP,
      distanceMeters: 350,
      walkingTimeMinutes: 4,
      price: { totalMinor: 125_050, printedPages: 20, perPageMinor: 450, perPageMixed: true },
    });
    await render(
      <ShopCard
        card={mixed}
        fulfilment="delivery"
        shopPrices
        onSend={noop}
        onClose={noop}
      />,
    );

    const unitNode = screen.getByText("about ₱4.50/sheet · shop price");
    expect(unitNode.props.numberOfLines).toBeUndefined();
    // Delivery never shows a walking time even at 350 m.
    expect(screen.getByText("350 m · 1 in line")).toBeTruthy();
    expect(screen.queryByText(/min walk/i)).toBeNull();
  });

  it("applies the same distance rule on AskPriceCard and labels HomeCard service fee cleanly", async () => {
    await render(
      <AskPriceCard
        card={{ ...FAR_SHOP, askPrice: true, price: null, quote: null }}
        fulfilment="pickup"
        rightsScope={null}
        onAsk={noop}
        onOpenPolicy={noop}
        onClose={noop}
      />,
    );
    expect(screen.getByText("Open now · 5.2 km")).toBeTruthy();
    expect(screen.queryByText(/min walk/i)).toBeNull();

    const home = printerCard({
      supplierId: "home_1",
      name: "Sample Hills",
      printerType: "home",
      location: null,
      barangay: "Sample Hills",
      distanceMeters: 1000,
      readyAt: null,
      price: { totalMinor: 500, printedPages: 1, perPageMinor: 450, perPageMixed: false },
      quote: {
        clientItemSubtotalMinor: 500,
        totalMinor: 500,
        printingMinor: 450,
        gridgoFeeMinor: 50,
      } as ExpressShop["quote"],
    });
    await render(
      <HomeCard
        card={home}
        fulfilment="pickup"
        revealedOn="accept"
        onSend={noop}
        onClose={noop}
      />,
    );
    expect(screen.getByText("1 page × ₱4.50")).toBeTruthy();
    expect(screen.getByText(EXPRESS_SERVICE_FEE_LABEL)).toBeTruthy();
    expect(screen.getByText("₱0.50")).toBeTruthy();
    expect(screen.getByRole("button", { name: `${EXPRESS_SERVICE_FEE_LABEL}, ₱0.50` })).toBeTruthy();
  });

  it("draws a home printer's breakdown without a fee row when GRIDGO's fee is zero", async () => {
    const home = printerCard({
      supplierId: "home_2",
      name: "Sample Hills",
      printerType: "home",
      location: null,
      barangay: "Sample Hills",
      distanceMeters: 1000,
      readyAt: null,
      price: { totalMinor: 450, printedPages: 1, perPageMinor: 450, perPageMixed: false },
      quote: { clientItemSubtotalMinor: 450, totalMinor: 450, printingMinor: 450, gridgoFeeMinor: 0 } as ExpressShop["quote"],
    });
    await render(<HomeCard card={home} fulfilment="pickup" revealedOn="accept" onSend={noop} onClose={noop} />);
    expect(screen.getByText("1 page × ₱4.50")).toBeTruthy();
    expectNoServiceFee(screen);
  });

  // One press in this file (last test): tapping the service fee row explains it inline.
  it("with the client fee switch off, labels GRIDGO's ₱0.50 service fee and shop unit price on ShopCard, announces the peso amount, and expands inline", async () => {
    await render(<ShopCard card={FAR_SHOP} fulfilment="pickup" shopPrices={false} onSend={noop} onClose={noop} />);

    const perPageNode = screen.getByText("₱4.50/page · shop price");
    expect(perPageNode.props.numberOfLines).toBeUndefined();
    expect(screen.getByText(EXPRESS_SERVICE_FEE_INCLUDED_LABEL)).toBeTruthy();
    expect(screen.getByText("₱0.50")).toBeTruthy();
    expect(screen.queryByText(SERVICE_FEE_EXPLAINER)).toBeNull();

    await fireEvent.press(screen.getByRole("button", { name: `${EXPRESS_SERVICE_FEE_INCLUDED_LABEL}, ₱0.50` }));
    expect(screen.getByText(SERVICE_FEE_EXPLAINER)).toBeTruthy();
  });
});
