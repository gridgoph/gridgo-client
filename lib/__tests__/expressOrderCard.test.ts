import { expressSpecLine } from "@/lib/express";
import { orderNeedsClient, orderStateMeta } from "@/lib/orderState";
import { acceptFirstExpress, acceptFirstOrder } from "@/test/acceptFirstFixtures";

const PRINT = {
  fileId: "file_1",
  pages: null,
  copies: 1,
  colour: "bw",
  paper: "a4",
  sides: "one" as const,
  layout: "fit_to_paper",
  note: "",
  acceptedWarnings: [],
};

/** UX review C-09: an Express request on the Orders tab, in the client's words. */
describe("an Express request on the Orders tab", () => {
  it("waits for a shop, not for a supplier's review", () => {
    expect(orderStateMeta(acceptFirstOrder()).label).toBe("Waiting for a shop");
    expect(orderNeedsClient(acceptFirstOrder())).toBe(false);
  });

  it("counts a pricier next shop or three refusals as Needs you", () => {
    const pricier = acceptFirstOrder({}, { reroute: { status: "price_check" } as never });
    expect(orderStateMeta(pricier)).toMatchObject({ label: "Your choice needed", tone: "warning" });
    expect(orderNeedsClient(pricier)).toBe(true);
    expect(orderNeedsClient(acceptFirstOrder({}, { reroute: { status: "exhausted" } as never }))).toBe(true);
  });

  it("writes pages, paper and copies instead of a quantity and a code", () => {
    expect(expressSpecLine(acceptFirstExpress({ printSettings: [PRINT], money: { ...acceptFirstExpress().money!, printedPages: 5 } }))).toBe(
      "5 pages · A4 · 1 copy",
    );
    expect(expressSpecLine(acceptFirstExpress({ printSettings: [PRINT, { ...PRINT, fileId: "file_2" }] }))).toBe("12 pages · 2 files");
    expect(expressSpecLine(acceptFirstExpress({ printSettings: [] }))).toBeNull();
  });
});
