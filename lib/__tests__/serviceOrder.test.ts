import { choiceGroups, quantityUnit, selectOption } from "@/lib/serviceOptions";
import { homeCategoryHref } from "@/lib/docsPage";
import * as api from "@/lib/api";
import {
  agreedPayment,
  canDiscussPrice,
  canReply,
  canSend,
  dateInput,
  editable,
  jobSummary,
  matchingShops,
  orderedQuantity,
  orderFlowOn,
  paymentMethods,
  pickupLabel,
  serviceRate,
  startJob,
  validDate,
} from "@/lib/serviceOrder";
import { checkLimit, checkout, jobBody, limits, quotes, readDeal, reply, services, submit } from "@/lib/serviceOrderApi";
import { agreed, job, service, shop, waiting } from "@/test/serviceOrder";

afterEach(() => jest.restoreAllMocks());

it("requires the explicit flow switch, including on servers with big orders and profiles", () => {
  expect(orderFlowOn(null)).toBe(false);
  expect(orderFlowOn({})).toBe(false);
  expect(orderFlowOn({ newOrderFlow: { enabled: false } })).toBe(false);
  expect(orderFlowOn({ newOrderFlow: { enabled: true } })).toBe(true);
});

it("keeps the cheapest client rate and its own full unit, and blocks unavailable services and Awards", () => {
  expect(serviceRate("marketing_collateral", service)).toEqual(service.rates[1]);
  expect(serviceRate("recognition_awards_signage", service)).toBeNull();
  expect(serviceRate("x", { ...service, rates: [] })).toBeNull();
  expect(serviceRate("x", { ...service, status: "soon" })).toBeNull();
  expect(serviceRate("x", { ...service, controls: [{ key: "size", label: "Size", options: [] }] })).toBeNull();
  expect(jobSummary(job)).toBe("A5");
  expect(jobSummary({ ...job, specs: { size: "a4" } })).toBe("A4");
});

it("requires a file and whole packs in pieces, counts all Express pages or plan sheets times copies", () => {
  expect(
    orderedQuantity({ ...startJob(service), links: [{ formatCode: "canva_link", url: "https://canva.com/test" }] }),
  ).toBeNull();
  expect(orderedQuantity(job)).toBe(50);
  expect(orderedQuantity({ ...job, quantity: 51 })).toBeNull();
  for (const express of ["documents", "plans"] as const) {
    expect(
      orderedQuantity({
        ...job,
        service: { ...service, express, quantityStep: 1 },
        files: [...job.files, ...job.files],
        quantity: 3,
      }),
    ).toBe(24);
  }
});

it("filters the map and list together by service, every attachment, minimum, price and distance", () => {
  const near = { ...shop, distanceMeters: 50, supplierId: "near", acceptedCodes: ["pdf", "google_drive"] };
  const far = { ...near, supplierId: "far", distanceMeters: 900 };
  const linked = { ...job, links: [{ formatCode: "google_drive", url: "https://drive.google.com/test" }] };
  expect(
    matchingShops(linked, [
      far,
      shop,
      { ...near, serviceId: "other" },
      { ...near, minimumOrderPieces: 51 },
      { ...near, price: { ...near.price, totalMinor: 0 } },
      { ...near, acceptedCodes: ["google_drive"] },
      near,
    ]),
  ).toEqual([near, far]);
});

it("starts with the client promise in Davao and only offers real collection points", () => {
  const date = dateInput(shop.readyAt);
  expect(date).toBe("2099-01-02");
  expect(validDate("2099-02-30")).toBe(false);
  expect(validDate("2000-01-01")).toBe(false);
  expect(pickupLabel("office")).toContain("GRIDGO Office");
  expect(pickupLabel("shop")).toBe("Pick up at shop");
  expect(canSend(shop, { date, addressId: null })).toBe(true);
  expect(canSend(shop, { date: "2099-01-01", addressId: null })).toBe(false);
  expect(canSend({ ...shop, pickup: null }, { date, addressId: null })).toBe(false);
  expect(canSend({ ...shop, selectable: false }, { date, addressId: "saved" })).toBe(false);
  expect(canSend({ ...shop, deliveryAvailable: false }, { date, addressId: "saved" })).toBe(false);
});

it("keeps normal Express fixed and permits negotiation with GRIDGO on a big Express job", () => {
  const express = { ...job, service: { ...service, express: "plans" as const } };
  expect(canDiscussPrice(waiting, express)).toBe(false);
  expect(canDiscussPrice({ ...waiting, supplierId: null }, express)).toBe(true);
  expect(canDiscussPrice({ ...waiting, priceMode: "fixed" }, job)).toBe(false);
  expect(canDiscussPrice(waiting, job)).toBe(true);
});

it("locks edits and opens payment only for an agreed, checked, balanced quote", () => {
  expect(editable(waiting)).toBe(true);
  expect(editable(agreed)).toBe(false);
  expect(agreedPayment(agreed)).toBe(agreed.payment);
  expect(agreedPayment({ ...agreed, orderId: "already-placed" })).toBeNull();
  expect(agreedPayment({ ...agreed, status: "waiting" })).toBeNull();
  expect(agreedPayment({ ...agreed, fileChecked: false })).toBeNull();
  expect(agreedPayment({ ...agreed, agreedMinor: 100 })).toBeNull();
  expect(agreedPayment({ ...agreed, payment: { ...agreed.payment!, items: [] } })).toBeNull();
});

it("checks live limits in limit units and refuses inconsistent and missing responses", async () => {
  const hit = { serviceId: service.serviceId, orderedQuantity: 50, limitQuantity: 50 };
  const call = jest
    .spyOn(api, "request")
    .mockResolvedValueOnce({ limits: [] })
    .mockResolvedValueOnce({ isBigOrder: true, triggers: [hit] })
    .mockResolvedValueOnce({ isBigOrder: false, triggers: [] })
    .mockResolvedValueOnce({ isBigOrder: true, triggers: [] })
    .mockRejectedValueOnce(new api.ApiError(404, {}));
  await expect(limits()).resolves.toEqual([]);
  await expect(checkLimit(job)).resolves.toEqual(hit);
  expect(call).toHaveBeenCalledWith("/me/big-order-limits/check", {
    method: "POST",
    body: JSON.stringify({ serviceId: service.serviceId, quantity: 50 }),
  });
  await expect(checkLimit(job)).resolves.toBeNull();
  await expect(checkLimit(job)).rejects.toThrow();
  await expect(checkLimit(job)).rejects.toThrow();
});

it("sends only file IDs and choices for quotes, scopes revisions and replies by version, and never submits a client-computed payment", async () => {
  const call = jest.spyOn(api, "request").mockResolvedValue({ services: [service] });
  await services("a&b");
  await quotes(job, null, new AbortController().signal);
  await submit(job, { target: "admin", need: "Print", date: "2099-01-01" }, null, "a");
  await submit(job, { target: "shop", supplierId: "shop", addressId: null, date: "2099-01-03" }, waiting, "b");
  await readDeal("id/1");
  await reply(waiting, { action: "accept", offerId: "offer" }, "c");
  await checkout(agreed, "qr", "d");
  const body = (i: number) => JSON.parse(String(call.mock.calls[i][1]?.body));
  expect(call.mock.calls[0][0]).toContain("a%26b");
  expect(body(1)).toEqual({ ...jobBody(job), origin: null });
  expect(body(1)).not.toHaveProperty("files");
  expect(body(2)).toMatchObject({ target: "admin" });
  expect(body(2)).not.toHaveProperty("supplierId");
  expect(body(3)).toMatchObject({ replaces: waiting.id, expectedVersion: 1 });
  expect(call.mock.calls[4][0]).toContain("/requests/id%2F1");
  expect(body(5)).toEqual({ action: "accept", offerId: "offer", expectedVersion: 1 });
  expect(body(6)).toEqual({ expectedVersion: 2, payment: { method: "qr" } });
  expect(call.mock.calls[6][1]?.headers).toEqual({ "Idempotency-Key": "d" });
});

it("routes Home circles only on opt-in, preserving the dedicated Docs screen otherwise", () => {
  expect(homeCategoryHref("document_publication", false)).toBe("/docs");
  expect(homeCategoryHref("marketing_collateral", false)).toBe("/request/marketing_collateral");
  expect(homeCategoryHref("document_publication", true)).toEqual({
    pathname: "/services",
    params: { category: "document_publication" },
  });
});

it("intersects API payment methods with account, address and live cash eligibility", () => {
  const settings = {
    issueWindowHours: 24,
    serviceFeeRateBps: 500,
    deliveryFeeBands: [],
    cash: { enabled: true, limitMinor: 7000 },
  };
  const user = { role: "client", accountType: "individual" } as api.User;
  const quote = { ...agreed.payment!, pickup: null, deliveryAddress: "Sample street" };
  expect(paymentMethods(agreed.payment!, settings, user)).toEqual(["qr"]);
  expect(paymentMethods(quote, settings, user)).toEqual(["qr", "cash"]);
  expect(paymentMethods({ ...quote, methods: ["qr"] }, settings, user)).toEqual(["qr"]);
  expect(paymentMethods({ ...quote, clientItemSubtotalMinor: 7000 }, settings, user)).toEqual(["qr"]);
  expect(paymentMethods(quote, settings, { ...user, accountType: "business" })).toEqual(["qr"]);
});

it.each(["price", "schedule"] as const)("only permits a reply to a current %s offer", (kind) => {
  const offer = { id: "id", status: "open" as const, kind, readyAt: shop.readyAt, totalMinor: 500 };
  const deal = { ...waiting, events: [offer] };
  expect(canReply(deal, job, "accept", "id")).toBe(true);
  expect(canReply(deal, job, "counter", "id")).toBe(true);
  expect(canReply(deal, job, "accept", "other")).toBe(false);
  expect(canReply({ ...deal, events: [{ ...offer, status: "superseded" }] }, job, "accept", "id")).toBe(false);
  expect(canReply({ ...deal, status: "agreed" }, job, "counter", "id")).toBe(false);
  expect(canReply({ ...deal, status: "declined" }, job, "message")).toBe(false);
  expect(canReply({ ...deal, status: "expired" }, job, "message")).toBe(false);
});

it("starts at the selected shirt minimum and blocks a smaller typed quantity", () => {
  const shirts = { ...service, serviceId: "ap_shirts", quantityStep: 1, controls: [
    { key: "box", label: "Print options", options: [{ id: "plain.front", label: "Plain · Front", minimumOrderPieces: 10 }] },
  ] };
  expect(startJob(shirts).quantity).toBe(10);
  expect(orderedQuantity({ ...startJob(shirts), files: job.files, quantity: 9 })).toBeNull();
  expect(orderedQuantity({ ...startJob(shirts), files: job.files })).toBe(10);
});

it("only offers printing an uploaded photo, never an in-shop shoot with delivery or office pickup", () => {
  const photos = { ...service, serviceId: "ap_id_photos", controls: [{ key: "box", label: "Print options", options: [
    { id: "2x2.shoot_in_shop", label: "2×2 · Shoot in shop" },
    { id: "1x1.print_my_photo", label: "1×1 · Print my photo" },
  ] }] };
  expect(startJob(photos).specs.box).toBe("1x1.print_my_photo");
  expect(serviceRate("document_publication", { ...photos, controls: [{ ...photos.controls[0], options: photos.controls[0].options.slice(0, 1) }] })).toBeNull();
});

it.each([
  ["ap_document_printing", "B&W / A4", ["Colour", "Size"]],
  ["ap_plans", "Whiteprint (B&W lines) / A1", ["Print type", "Size"]],
  ["ap_flyers", "A5 / Two sides", ["Size", "Print sides"]],
  ["ap_brochures", "Bi-fold / Matte 150gsm", ["Fold", "Paper"]],
  ["ap_business_cards", "Glossy / One side", ["Finish", "Print sides"]],
  ["ap_shirts", "Plain shirt / Front only", ["Shirt", "Print sides"]],
  ["ap_id_photos", "Passport / Print my photo", ["Size", "Photo"]],
] as const)("keeps the original box ID when splitting %s", (serviceId, label, titles) => {
  const draft = startJob({ ...service, serviceId, controls: [
    { key: "box", label: "Print options", options: [{ id: "first.second", label }] },
  ] });
  expect(choiceGroups(draft).map((group) => group.label)).toEqual(titles);
  expect(jobBody(draft).specs).toEqual({ box: "first.second" });
});

it("raises quantity when the selected box requires a larger pack minimum", () => {
  const draft = startJob({ ...service, controls: [
    { key: "box", label: "Print options", options: [
      { id: "a5.one", label: "A5 / One side" },
      { id: "a4.one", label: "A4 / One side", minimumOrderPieces: 200 },
    ] },
  ] });
  expect(draft.quantity).toBe(50);
  expect(selectOption(draft, "box", "a4.one").quantity).toBe(200);
  expect(quantityUnit({ ...service, rates: [{ unit: "per set", clientBasePriceMinor: 100 }] }, 1)).toBe("set");
});
