import { fireEvent, render, screen } from "@testing-library/react-native";

import { AskPriceCard, HomeCard, ShopCard, UnavailableCard } from "@/components/express/PrinterCard";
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

  // 7AF18935 review, red 2: ₱146.50 was "total / ₱3/page · shop price / fee ₱11" with nothing else.
  it("shows a storefront delivery card's printing, fee, delivery and discount so they add up to the total", async () => {
    const delivery = printerCard({
      ...FAR_SHOP,
      deliveryFeeMinor: 8900,
      price: { totalMinor: 14650, printedPages: 18, perPageMinor: 300, perPageMixed: false },
      quote: {
        clientItemSubtotalMinor: 6500,
        printingMinor: 5400,
        gridgoFeeMinor: 1100,
        deliveryFeeMinor: 8900,
        voucherDiscountMinor: 750,
        voucher: { name: "Welcome voucher" },
        totalMinor: 14650,
      } as unknown as ExpressShop["quote"],
    });
    await render(<ShopCard card={delivery} fulfilment="delivery" shopPrices={false} onSend={noop} onClose={noop} />);
    expect(screen.getByText("₱146.50")).toBeTruthy();
    expect(screen.getByText("18 pages × ₱3 · shop price")).toBeTruthy();
    expect(screen.getByText("₱54")).toBeTruthy();
    expect(screen.getByRole("button", { name: `${EXPRESS_SERVICE_FEE_LABEL}, ₱11` })).toBeTruthy();
    expect(screen.getByText("₱89")).toBeTruthy();
    expect(screen.getByText("Welcome voucher")).toBeTruthy();
    expect(screen.getByText("−₱7.50")).toBeTruthy();
  });

  // 7AF18935 second review, amber 3: a zero-fee delivery quote still explains its fare and voucher.
  it("shows a zero-fee storefront delivery card's printing, delivery and discount, with no fee row", async () => {
    const delivery = printerCard({
      ...FAR_SHOP,
      deliveryFeeMinor: 8900,
      price: { totalMinor: 13550, printedPages: 18, perPageMinor: 300, perPageMixed: false },
      quote: {
        clientItemSubtotalMinor: 5400,
        printingMinor: 5400,
        gridgoFeeMinor: 0,
        deliveryFeeMinor: 8900,
        voucherDiscountMinor: 750,
        voucher: { name: "Welcome voucher" },
        totalMinor: 13550,
      } as unknown as ExpressShop["quote"],
    });
    await render(<ShopCard card={delivery} fulfilment="delivery" shopPrices={false} onSend={noop} onClose={noop} />);
    expect(screen.getByTestId("shop-card-breakdown")).toBeTruthy();
    expect(screen.getByText("18 pages × ₱3")).toBeTruthy();
    expect(screen.getByText("₱89")).toBeTruthy();
    expect(screen.getByText("−₱7.50")).toBeTruthy();
    expectNoServiceFee(screen);
  });

  it("draws a home printer's discount, and no parts at all when they would not add up", async () => {
    const home = printerCard({
      supplierId: "home_3",
      name: "Sample Hills",
      printerType: "home",
      location: null,
      barangay: "Sample Hills",
      distanceMeters: 1000,
      readyAt: null,
      price: { totalMinor: 700, printedPages: 1, perPageMinor: 300, perPageMixed: false },
      quote: { clientItemSubtotalMinor: 800, totalMinor: 700, printingMinor: 300, gridgoFeeMinor: 500, organizationDiscountMinor: 100 } as ExpressShop["quote"],
    });
    await render(<HomeCard card={home} fulfilment="pickup" revealedOn="accept" onSend={noop} onClose={noop} />);
    expect(screen.getByText("Organization discount")).toBeTruthy();
    expect(screen.getByText("−₱1")).toBeTruthy();
    const short = printerCard({ ...home, quote: { ...home.quote, organizationDiscountMinor: 0 } as ExpressShop["quote"] });
    await render(<HomeCard card={short} fulfilment="pickup" revealedOn="accept" onSend={noop} onClose={noop} />);
    expect(screen.queryByText("1 page × ₱3")).toBeNull();
    expect(screen.getByText("₱7")).toBeTruthy();
  });

  // One press in this file (last test): tapping the service fee row explains it inline.
  it("with the client fee switch off, splits ShopCard's total into printing and GRIDGO's ₱0.50 fee, announces the peso amount, and expands inline", async () => {
    await render(<ShopCard card={FAR_SHOP} fulfilment="pickup" shopPrices={false} onSend={noop} onClose={noop} />);

    const perPageNode = screen.getByText("₱4.50/page · shop price");
    expect(perPageNode.props.numberOfLines).toBeUndefined();
    // 26 × ₱4.50 is not the ₱120 printing, so the row says Printing rather than a sum that is not.
    expect(screen.getByText("Printing · shop price")).toBeTruthy();
    expect(screen.getByText("₱120")).toBeTruthy();
    expect(screen.getByText(EXPRESS_SERVICE_FEE_LABEL)).toBeTruthy();
    expect(screen.getByText("₱0.50")).toBeTruthy();
    expect(screen.queryByText(EXPRESS_SERVICE_FEE_INCLUDED_LABEL)).toBeNull();
    expect(screen.queryByText(SERVICE_FEE_EXPLAINER)).toBeNull();

    await fireEvent.press(screen.getByRole("button", { name: `${EXPRESS_SERVICE_FEE_LABEL}, ₱0.50` }));
    expect(screen.getByText(SERVICE_FEE_EXPLAINER)).toBeTruthy();
  });
});

// Phone check, 19 Dec 2026: "Dara Bluepr…" on a 320 dp phone. A shop the client is about to
// knock or ask keeps its whole name, and the Ask price card its distance, on up to two lines.
describe("names that are not cut", () => {
  it("lets a closed shop's name wrap on its card", async () => {
    await render(
      <UnavailableCard
        card={{ ...printerCard({ name: "Dara Blueprint and Plans" }), expressAvailable: false, selectable: false, unavailableReason: "closed_now" }}
        onRegular={() => {}}
        onClose={() => {}}
      />,
    );
    expect(screen.getByText("Dara Blueprint and Plans").props.numberOfLines).toBe(2);
  });
});
