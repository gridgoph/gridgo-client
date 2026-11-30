import { checkoutExpress, checkoutExpressGroup, expressOnMyWay, sendShopQuickMessage } from "@/lib/api";

let sent: { path: string; method: string; body: unknown }[] = [];

beforeEach(() => {
  sent = [];
  jest.spyOn(global, "fetch").mockImplementation(async (input, init) => {
    sent.push({
      path: String(input).replace(/^https?:\/\/[^/]+/, ""),
      method: init?.method ?? "GET",
      body: init?.body ? JSON.parse(String(init.body)) : undefined,
    });
    return new Response("{}", { status: 200, headers: { "content-type": "application/json" } });
  });
});
afterEach(() => jest.restoreAllMocks());

// 83C6494A: this build shows I'm on my way, so a solo Express order opts in; a group keeps its own flow.
it("asks for the I'm on my way PIN on a solo Express checkout only", async () => {
  const input = { confirmation: "conf", payment: null, artworkRights: null };
  await checkoutExpress("cart_1", input);
  await checkoutExpressGroup("grp_1", input);
  expect((sent[0].body as { expressPickupPin?: string }).expressPickupPin).toBe("on_my_way");
  expect((sent[1].body as { expressPickupPin?: string }).expressPickupPin).toBeUndefined();
});

it("taps I'm on my way and sends a quick message on the documented routes", async () => {
  await expressOnMyWay("ord_1");
  await sendShopQuickMessage("ord_1", { code: "keep_until", time: "17:00" });
  expect(sent).toEqual([
    { path: "/orders/ord_1/express/on-my-way", method: "POST", body: {} },
    { path: "/orders/ord_1/client-shop-chat/messages", method: "POST", body: { quickMessage: { code: "keep_until", time: "17:00" } } },
  ]);
});
