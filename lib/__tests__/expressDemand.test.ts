import type { StoredFile } from "@/lib/api";
import { defaultPrint, type ExpressPrint } from "@/lib/express";
import { demandBody, demandJob } from "@/lib/expressDemand";

const file = (fileId: string, pageCount: number) =>
  ({ fileId, state: "ready", detectedContentType: "application/pdf", detected: { pageCount } }) as StoredFile;

const doc = (fileId: string, patch: Partial<ExpressPrint> = {}): ExpressPrint => ({ ...defaultPrint(file(fileId, 1)), ...patch });

describe("demandJob", () => {
  it("counts every printed page of a documents order", () => {
    const prints = [doc("a", { copies: 2 }), doc("b", { pageRange: "1-3", colour: "colour" })];
    expect(demandJob(prints, [file("a", 4), file("b", 10)])).toEqual({ productType: "documents", paper: "a4", colour: "bw", quantity: 11 });
  });

  it("sends a plan's size, type and blue colour", () => {
    const plan = doc("p", { product: "plans", planType: "blue_ink", planSize: "a1", copies: 3 });
    expect(demandJob([plan], [file("p", 2)])).toEqual({ productType: "plans", paper: "a1", planType: "blue_ink", colour: "blue", quantity: 6 });
  });

  it("keeps a Whiteprint's own colour", () => {
    const plan = doc("p", { product: "plans", planType: "whiteprint", planSize: "24x36", planColour: "colour" });
    expect(demandJob([plan], [file("p", 1)])).toMatchObject({ planType: "whiteprint", colour: "colour", quantity: 1 });
  });

  it("sends nothing while a page count is unknown or the range selects none", () => {
    expect(demandJob([doc("a")], [])).toBeNull();
    expect(demandJob([doc("a", { pageRange: "9" })], [file("a", 2)])).toBeNull();
    expect(demandJob([], [])).toBeNull();
  });
});

describe("demandBody", () => {
  it("carries the point, the fulfilment and the job, and nothing else", () => {
    const body = demandBody({ prints: [doc("a")], files: [file("a", 12)], place: { lat: 7.07, lng: 125.61 }, fulfilment: "pickup" });
    expect(body).toEqual({
      location: { lat: 7.07, lng: 125.61 },
      fulfillmentMode: "pickup",
      job: { productType: "documents", paper: "a4", colour: "bw", quantity: 12 },
    });
  });

  it("waits for a place", () => {
    expect(demandBody({ prints: [doc("a")], files: [file("a", 1)], place: null, fulfilment: "pickup" })).toBeNull();
  });
});
