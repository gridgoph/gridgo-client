import { render, screen } from "@testing-library/react-native";

import { AskPriceCard } from "@/components/express/PrinterCard";
import { EXPRESS_LINK_NOT_ASKED } from "@/lib/expressDesignLinks";
import { useExpress } from "@/store/express";
import { printerCard } from "@/test/whoPrintsFixtures";

const noop = () => undefined;
const CARD = printerCard({ supplierId: "shop_ask", name: "Sample Corner", askPrice: true, price: null, quote: null });

function ask() {
  return render(
    <AskPriceCard card={CARD} fulfilment="pickup" rightsScope={null} onAsk={noop} onOpenPolicy={noop} onClose={noop} />,
  );
}

beforeEach(() => useExpress.getState().reset());

// Review of #594 (F1): a price request keeps no design link, so the card says so where the client asks.
describe("Ask price and design links", () => {
  it("says the link is not sent with a price request", async () => {
    useExpress.setState({ links: [{ formatCode: "canva_link", url: "https://www.canva.com/design/DAF1/view" }] });
    await ask();
    expect(screen.getByText(EXPRESS_LINK_NOT_ASKED)).toBeTruthy();
  });

  it("says nothing about links when there are none", async () => {
    await ask();
    expect(screen.queryByText(EXPRESS_LINK_NOT_ASKED)).toBeNull();
  });
});
