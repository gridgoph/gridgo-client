import { printLine } from "@/lib/orderTracker";
import type { Order } from "@/lib/api";
import { extrasRows, moneyRows } from "@/lib/acceptFirst";
import {
  bodySegments,
  expressChatFrom,
  expressMessageFrom,
  initialsOf,
  noteAfterId,
  chatFileLabel,
  clientFileIds,
  orderBar,
  privacyNote,
  senderLine,
  systemLine,
} from "@/lib/expressChat";
import { MONEY, acceptFirstOrder, acceptedOrder } from "@/test/acceptFirstFixtures";

// Report 2F969819 / gridgo-client#482. Invented sample shops and people only.

const message = (overrides: Record<string, unknown> = {}) =>
  expressMessageFrom({ id: "m1", body: "Hello", mine: false, createdAt: "2026-11-30T06:41:00.000Z", attachments: [], ...overrides })!;

describe("the order bar on a delivery", () => {
  it.each([
    ["rider_assigned", "Ready for the rider"],
    ["picked_up", "On its way"],
    ["out_for_delivery", "On its way"],
  ] as const)("says where the package is at %s", (state, title) => {
    // Express itself stays "ready" until the door.
    const order = acceptedOrder([], { status: "ready" });
    expect(orderBar({ ...order, state, fulfillmentMode: "delivery" }, 0)).toMatchObject({ title });
  });
});

describe("the chat payload", () => {
  it("reads the Express chat block, leaving time-picked replies to the tracker", () => {
    const chat = expressChatFrom({
      status: "open",
      unread: 2,
      quickReplies: [
        { code: "staple", text: "Can you staple it?" },
        { code: "keep_until", text: "Please keep it until {time}", needsTime: true },
      ],
      calling: { available: false, reason: "calling_service_not_configured" },
    });
    expect(chat).toEqual({
      status: "open",
      unread: 2,
      quickReplies: [{ code: "staple", text: "Can you staple it?" }],
      callingAvailable: false,
      warning: null,
      priceDiscussion: null,
    });
  });

  it("never reads an unknown status as open", () => {
    expect(expressChatFrom({ status: "paused" }).status).toBe("read_only");
    expect(expressChatFrom(null).callingAvailable).toBe(false);
  });

  it("keeps the staff first name, the shop, the system step and withheld files", () => {
    const row = message({
      senderFirstName: "Mila",
      senderShop: "Sample Print Hub",
      systemEvent: "accepted",
      hiddenAttachments: [{ marker: "number hidden" }],
    });
    expect(row).toMatchObject({ senderFirstName: "Mila", senderShop: "Sample Print Hub", systemEvent: "accepted", hiddenFiles: 1 });
    expect(expressMessageFrom({ id: "x", createdAt: "not a date" })).toBeNull();
  });
});

describe("hidden numbers", () => {
  it("turns each server marker into a chip between the words", () => {
    expect(bodySegments("If may problema text me at [number hidden] ha")).toEqual([
      { kind: "text", text: "If may problema text me at" },
      { kind: "hidden" },
      { kind: "text", text: "ha" },
    ]);
    // An older regular-order marker reads the same.
    expect(bodySegments("[contact hidden]")).toEqual([{ kind: "hidden" }]);
    expect(bodySegments("Ready in 10 mins. 3 sets × ₱1")).toEqual([{ kind: "text", text: "Ready in 10 mins. 3 sets × ₱1" }]);
  });

  it("puts the lock note after the first message something was hidden from", () => {
    const plain = message({ id: "a" });
    const hidden = message({ id: "b", body: "Text me at [number hidden]" });
    const file = message({ id: "c", hiddenAttachments: [{ marker: "number hidden" }] });
    expect(noteAfterId([plain, hidden, file])).toBe("b");
    expect(noteAfterId([plain])).toBeNull();
  });
});

describe("words", () => {
  it("names who replied, and the shop on its steps", () => {
    expect(senderLine(message({ senderFirstName: "Mila", senderShop: "Sample Print Hub" }))).toEqual({ name: "Mila", shop: "Sample Print Hub" });
    expect(senderLine(message({ mine: true, senderFirstName: "Mila" }))).toBeNull();
    expect(systemLine(message({ systemEvent: "accepted", senderShop: "Sample Print Hub" }), "x")).toBe("Sample Print Hub accepted your order");
    expect(systemLine(message({ systemEvent: "ready" }), "Corner Copy Shop")).toBe("Corner Copy Shop marked it ready");
  });

  it("says what is hidden and who can reply", () => {
    expect(privacyNote(false)).toBe(
      "Phone numbers, wallet numbers and payment QR codes stay hidden.",
    );
    expect(privacyNote(true)).toBe(
      "Anyone on the shop team can reply. Numbers and payment QR codes stay hidden.",
    );
  });

  it("draws the shop's initials", () => {
    expect(initialsOf("Sample Print Hub")).toBe("SP");
    expect(initialsOf("Corner")).toBe("CO");
  });
});

describe("the order bar", () => {
  const print = [{ fileId: "f1", pages: { printed: 12 }, copies: 1, colour: "bw", paper: "a4", sides: "one", layout: "", note: "", acceptedWarnings: [] }];

  it("counts down while the shop decides, with the file and its print", () => {
    const order = acceptFirstOrder({ artworkName: "Class-Report.pdf" } as Partial<Order>, { printSettings: print as never });
    const bar = orderBar(order, Date.parse(order.expressOrder!.acceptBy!) - 42_000);
    expect(bar.tone).toBe("waiting");
    expect(bar.title).toBe("Waiting for them to accept · 0:42");
    expect(bar.line).toBe("Class-Report.pdf · 12 pages · A4 · B&W");
  });

  it("never reads Accepted while nobody has taken the job", () => {
    const order = acceptFirstOrder({ artworkName: "Class-Report.pdf" } as Partial<Order>, {
      printSettings: print as never,
      reroute: { status: "exhausted" } as never,
    });
    expect(orderBar(order, Date.now())).toMatchObject({ tone: "plain", title: "Finding a shop" });
  });

  it("separates an accepted order awaiting payment review from printing", () => {
    const accepted = acceptedOrder([], { status: "accepted" }, { state: "payment_authorized" });
    const printing = acceptedOrder([], { status: "printing" }, { state: "production" });
    expect(orderBar(accepted, Date.now()).title).toBe("Order accepted");
    expect(orderBar(printing, Date.now()).title).toBe("Printing now");
  });

  it("is ready for pickup with the reference and the agreed extra", () => {
    const order = acceptedOrder([], {
      status: "ready",
      printSettings: print as never,
      shopExtras: { version: 1, applied: true, printingMinor: 3600, extrasMinor: 300, totalMinor: 4800, items: [
        { label: "Staple by set", quantity: 3, unitPriceMinor: 100, amountMinor: 300, addedBy: "shop" },
      ] },
    }, { state: "awaiting_collection" });
    const bar = orderBar(order, Date.now());
    expect(bar).toMatchObject({ tone: "done", title: "Ready for pickup" });
    expect(bar.line).toMatch(/· 12 pages · A4 · B&W · Staple by set$/);
  });
});

describe("the file in the order bar (UX review C-15)", () => {
  const prepared = {
    fileId: "file_ready",
    sourceFileId: "file_upload",
    pages: { printed: 5 },
    copies: 1,
    colour: "colour",
    paper: "a4",
    sides: "one",
    layout: "",
    note: "",
    acceptedWarnings: [],
    printVersion: 2,
    colourMode: "auto",
  };

  it("names the client's own upload, never GRIDGO's prepared copy, and says colour is set by page", () => {
    const order = acceptFirstOrder({ artworkName: "print-ready.pdf" } as Partial<Order>, {
      printSettings: [prepared] as never,
      money: { ...MONEY, printedPages: 5 },
    });
    expect(clientFileIds(order)).toEqual(["file_upload"]);
    expect(orderBar(order, Date.now(), "Research-Paper-Draft.pdf").line).toBe("Research-Paper-Draft.pdf · 5 pages · A4 · Colour by page");
    // Before the name is read, the prepared copy's name is not drawn.
    expect(chatFileLabel(order, null)).toBeNull();
    expect(orderBar(order, Date.now()).line).toBe("5 pages · A4 · Colour by page");
  });

  it("counts several files instead of naming one", () => {
    const order = acceptFirstOrder({ artworkName: "print-ready.pdf" } as Partial<Order>, {
      printSettings: [prepared, { ...prepared, fileId: "file_ready_2", sourceFileId: "file_upload_2" }] as never,
    });
    expect(chatFileLabel(order, null)).toBe("2 files");
  });

  // Review of #517: a real dev order names the prepared copy with no upload behind it.
  it("draws the pages and settings, not the prepared copy's name, when an older payload has no upload", () => {
    const order = acceptFirstOrder({ artworkName: "print-ready.pdf" } as Partial<Order>, {
      printSettings: [{ ...prepared, sourceFileId: undefined }] as never,
      money: { ...MONEY, printedPages: 5 },
    });
    expect(chatFileLabel(order, null)).toBeNull();
    expect(chatFileLabel(order, "print-ready.pdf")).toBeNull();
    expect(orderBar(order, Date.now(), "print-ready.pdf").line).toBe("5 pages · A4 · Colour by page");
  });

  it("keeps the order's own name when the shop prints the upload itself", () => {
    const order = acceptFirstOrder({ artworkName: "Class-Report.pdf" } as Partial<Order>, {
      printSettings: [{ ...prepared, sourceFileId: undefined, printVersion: undefined, colour: "bw" }] as never,
    });
    expect(chatFileLabel(order, null)).toBe("Class-Report.pdf");
    expect(printLine(order)).toBe("12 pages · A4 · B&W");
  });
});

describe("extras in the total", () => {
  const extras = {
    version: 1,
    applied: true,
    printingMinor: 10800,
    extrasMinor: 300,
    totalMinor: 13350,
    items: [{ label: "Staple by set", quantity: 3, unitPriceMinor: 100, amountMinor: 300, addedBy: "shop" as const, marker: "added by shop" }],
  };

  it("lists each extra marked added by shop, between printing and the fee", () => {
    const rows = moneyRows(
      { ...MONEY, printingMinor: 10800, extrasMinor: 300, gridgoFeeMinor: 2250, totalMinor: 13350, printedPages: 36 },
      { showFee: true, delivery: false, home: false, extras },
    );
    expect(rows.map((row) => [row.label, row.value, row.tag ?? null])).toEqual([
      ["Printing · 36 pages × ₱3 · shop price", "₱108", null],
      ["Staple by set · 3 ×", "₱3", "added by shop"],
      ["GRIDGO service fee", "₱22.50", null],
      ["Total", "₱133.50", null],
    ]);
  });

  it("shows nothing for extras the shop has not accepted with", () => {
    expect(extrasRows({ ...extras, applied: false })).toEqual([]);
    expect(extrasRows(null)).toEqual([]);
  });
});
