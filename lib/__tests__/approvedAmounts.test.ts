import * as api from "@/lib/api";
import { approvedAmounts } from "@/lib/totalChanged";

const quote = { totalMinor: 10_000, downpaymentMinor: 7_500 };

it("says what is approved in full and what is paid now", () => {
  expect(approvedAmounts(quote, {})).toEqual({ expectedTotalMinor: 10_000, expectedDueNowMinor: 7_500 });
  expect(approvedAmounts(quote, { cash: true })).toEqual({ expectedTotalMinor: 10_000, expectedDueNowMinor: 10_000 });
  expect(approvedAmounts({ ...quote, downpaymentMinor: 0 }, {})).toEqual({ expectedTotalMinor: 10_000, expectedDueNowMinor: 0 });
  expect(approvedAmounts(quote, { later: true })).toEqual({ expectedTotalMinor: 10_000 });
  expect(approvedAmounts({ totalMinor: null }, {})).toEqual({});
});

it("carries them in every checkout body", async () => {
  const send = jest.spyOn(global, "fetch").mockImplementation(async () => new Response("{}", { status: 201 }));
  const approved = { expectedTotalMinor: 10_000, expectedDueNowMinor: 0 };
  const input = { confirmation: "c", payment: null, artworkRights: null, approved };
  await api.checkoutCart("cart_1", null, null, null, undefined, "key", undefined, approved);
  await api.checkoutExpress("cart_1", input);
  await api.checkoutExpressGroup("grp_1", input);
  const bodies = send.mock.calls.map(([, init]) => JSON.parse(String(init?.body)));
  expect(bodies).toHaveLength(3);
  for (const body of bodies) expect(body).toMatchObject(approved);
  send.mockRestore();
});
