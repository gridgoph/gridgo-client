import { printingLabel, queueWords, type Printer } from "@/lib/onePrinter";
import type { PrintService } from "@/lib/serviceOrder";
import { file, job, shop } from "@/test/serviceOrder";

const printer: Printer = { ...shop, isOpenNow: true, selectionToken: "token" };
const documents = { ...job.service, serviceId: "ap_document_printing", perPage: true, quantityStep: 1, quantityUnit: "copies" } as PrintService;

describe("queueWords", () => {
  // Issue report 7AF18935: the Print now sheet left the shop's line out.
  it("says the shop's line on Print now, for none and for some", () => {
    expect(queueWords({ ...printer, jobsAhead: 0 }, "now")).toBe("No line");
    expect(queueWords({ ...printer, jobsAhead: 1 }, "now")).toBe("1 in line");
  });

  it("says nothing for a dated order, whose card carries no counted line", () => {
    expect(queueWords({ ...printer, jobsAhead: 0 }, "dated")).toBeNull();
  });

  it("says nothing for a shop that cannot take the order", () => {
    expect(queueWords({ ...printer, selectable: false, jobsAhead: 0 }, "now")).toBeNull();
    expect(queueWords({ ...printer, isOpenNow: false, jobsAhead: 2 }, "now")).toBeNull();
  });
});

describe("printingLabel", () => {
  it("counts a document's printed pages: its pages times the copies", () => {
    expect(printingLabel({ ...job, service: documents, quantity: 2 })).toBe("Printing · 8 pages");
    expect(printingLabel({ ...job, service: documents, quantity: 1, files: [{ file: { ...file, detected: { pageCount: 1 } } as typeof file, formatCode: "pdf" }] }))
      .toBe("Printing · 1 page");
  });

  it("counts pieces for a product sold by the piece", () => {
    expect(printingLabel({ ...job, quantity: 100 })).toBe("Printing · 100 pcs");
  });

  it("names no count it cannot work out", () => {
    expect(printingLabel({ ...job, files: [] })).toBe("Printing");
  });
});
