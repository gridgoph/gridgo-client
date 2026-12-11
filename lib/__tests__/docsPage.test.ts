import { categoryHref, docsRowMeta, docsRows, expressDocsSummary, expressReadyLine, readyInLabel } from "@/lib/docsPage";
import { DOCS_CATEGORY, docsBoards, docsItem, docsBoard, expressShop } from "@/test/docsPageFixtures";

const NOW = Date.parse("2026-12-01T02:00:00.000Z");

describe("docsRows (32D616D3)", () => {
  it("puts the report's products first in its words, then the other listed products, and leaves off the unlisted", () => {
    const rows = docsRows(DOCS_CATEGORY, docsBoards());
    expect(rows.map((row) => row.name)).toEqual(["Booklets & soft binding", "Thesis hardbound", "ID photos"]);
    // Express's own product is the pinned row, risograph has no shop, certificates no product.
    expect(rows.map((row) => row.code)).not.toContain("document_printing");
    expect(rows.map((row) => row.code)).not.toContain("risograph");
  });

  it("counts shops, quotes GRIDGO's cheapest price and the fastest production time", () => {
    const [booklets, hardbound] = docsRows(DOCS_CATEGORY, docsBoards());
    expect(booklets).toMatchObject({ shopCount: 2, unit: "per book", line: "Readings, modules, manuals", timeLine: "2 working days" });
    expect(booklets.listing.clientFromPriceMinor).toBe(3300);
    expect(hardbound).toMatchObject({ shopCount: 1, timeLine: "1–2 working days" });
  });

  it("keeps the listing's own unit when it is not sold per item", () => {
    const boards = [docsBoard("user_shop_a", [docsItem("booklets", { pricingUnit: "per_page" })])];
    expect(docsRows(DOCS_CATEGORY, boards)[0].unit).toBe("per page");
  });

  it("draws nothing when no shop lists a document product", () => {
    expect(docsRows(DOCS_CATEGORY, [])).toEqual([]);
  });
});

describe("Express Documents summary", () => {
  it("counts open printers near the client and the soonest ready time", () => {
    const shops = [
      expressShop("user_shop_a", "2026-12-01T02:10:00.000Z"),
      expressShop("user_shop_b", "2026-12-01T02:25:00.000Z"),
      expressShop("user_shop_c", "2026-12-01T02:05:00.000Z", { selectable: false }),
    ];
    const summary = expressDocsSummary(shops, docsBoards(), NOW);
    expect(summary).toMatchObject({ shopCount: 2, readyIn: "~10 min" });
    expect(summary.listing?.clientFromPriceMinor).toBe(290);
    expect(expressReadyLine(summary)).toBe("Ready in ~10 min · 2 shops near you");
  });

  it("says nothing about nearby shops before GRIDGO knows where the client is", () => {
    const summary = expressDocsSummary(null, docsBoards(), NOW);
    expect(expressReadyLine(summary)).toBeNull();
    expect(summary.listing?.clientFromPriceMinor).toBe(290);
  });

  it("says when no printer is open near the client", () => {
    expect(expressReadyLine(expressDocsSummary([], [], NOW))).toBe("No shops open near you right now");
  });

  it("reads hours past an hour, and never a past time", () => {
    expect(readyInLabel(["2026-12-01T04:00:00.000Z"], NOW)).toBe("~2 h");
    expect(readyInLabel(["2026-12-01T01:00:00.000Z"], NOW)).toBe("~1 min");
    expect(readyInLabel([null], NOW)).toBeNull();
  });

  it("writes a row's meta short enough for one line (UX review C-10)", () => {
    expect(docsRowMeta({ timeLine: "12 working days", shopCount: 1 })).toBe("12 working days · 1 shop");
    expect(docsRowMeta({ timeLine: null, shopCount: 3 })).toBe("3 shops");
  });
});

describe("categoryHref", () => {
  it("routes Documents & publications to the Docs page", () => {
    expect(categoryHref("document_publication")).toBe("/docs");
  });

  it("routes every other category to its category screen", () => {
    expect(categoryHref("marketing_promotional")).toBe("/request/marketing_promotional");
    expect(categoryHref("corporate_event_merch")).toBe("/request/corporate_event_merch");
    expect(categoryHref("event_merchandise")).toBe("/request/event_merchandise");
  });
});
