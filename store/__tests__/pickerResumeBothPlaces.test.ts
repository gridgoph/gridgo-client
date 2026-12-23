import AsyncStorage from "@react-native-async-storage/async-storage";

import * as api from "@/lib/api";
import { setLiveOwner } from "@/lib/live";
import { resetServerClock } from "@/lib/serverClock";
import { useCart } from "@/store/cart";
import { usePickerResume } from "@/store/pickerResume";
import { acceptedOrder, QR_OPTION } from "@/test/acceptFirstFixtures";

/** An Express payment and a regular checkout each keep their own place. */

const mockReturned: { current: { id: string; answer: unknown } | null } = { current: null };
const mockClearPending = jest.fn();
jest.mock("@/lib/expressPicker", () => ({
  ...jest.requireActual("@/lib/expressPicker"),
  // As the native module: a read hands the answer over once, and any read or clear forgets it.
  androidPicker: () => ({
    takeResult: async (id: string) => {
      const held = mockReturned.current;
      mockReturned.current = null;
      return held?.id === id ? held.answer : null;
    },
  }),
  clearPendingPicks: () => { mockReturned.current = null; mockClearPending(); },
  discardPickerCopy: jest.fn(),
}));
jest.mock("@/lib/api", () => ({ ...jest.requireActual("@/lib/api"), getOrder: jest.fn() }));

const EXPRESS = { kind: "express_receipt", orderId: "order_1" } as const;
const CHECKOUT = { kind: "checkout_receipt", cartId: "cart_1", cartVersion: 4, reference: "7310000130001", askedMinor: 61100, qrMinor: null } as const;
const FILE = { canceled: false, assets: [{ uri: "file:///data/cache/gridgo-picker/pick1.tmp", name: "receipt.png" }] };

const resume = () => usePickerResume.getState();
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
function signIn(owner: string | null) {
  setLiveOwner(owner);
  resume().setOwner(owner);
}
async function restart() {
  await settle();
  // A new process: nothing in memory, and nobody signed out.
  usePickerResume.setState({ owner: null, attempt: null, offer: null, offerOrder: null, recovered: null, receipt: null, checkout: null, checkoutOffer: null });
  signIn("u1");
  await resume().load();
}
async function killedBehind(target: typeof EXPRESS | typeof CHECKOUT, answer: unknown = null) {
  const id = (await resume().begin(target as never)) as string;
  expect(id).toBeTruthy();
  resume().launched(id);
  mockReturned.current = answer ? { id, answer } : null;
}

beforeEach(async () => {
  await AsyncStorage.clear();
  mockReturned.current = null;
  mockClearPending.mockClear();
  resetServerClock(0, true);
  jest.mocked(api.getOrder).mockResolvedValue(acceptedOrder([QR_OPTION]));
  useCart.setState({ hydrated: true, cartId: "cart_1", cart: { id: "cart_1", state: "draft", version: 4, lines: [] } as never });
  signIn(null);
  signIn("u1");
  mockClearPending.mockClear();
});

it("a regular checkout's picker, even a cancelled one, leaves the Express payment on Home and on disk", async () => {
  await killedBehind(EXPRESS);
  await restart();
  expect(resume().offer).toMatchObject(EXPRESS);

  const second = (await resume().begin(CHECKOUT as never)) as string;
  expect(resume().offer).toMatchObject(EXPRESS);
  await resume().settled(second);
  expect(resume()).toMatchObject({ attempt: null, offer: EXPRESS });

  await restart();
  expect(resume().offer).toMatchObject(EXPRESS);
  expect(await resume().claim()).toMatchObject(EXPRESS);
});

it.each([
  ["the checkout's", EXPRESS, CHECKOUT],
  ["the Express order's", CHECKOUT, EXPRESS],
])("both survive a restart, and the file is %s, whose picker was last", async (_name, first, last) => {
  await killedBehind(first);
  await restart();
  await killedBehind(last, FILE);
  await restart();
  expect(resume().recovered).toMatchObject({ kind: last.kind, assets: FILE.assets });

  resume().openRecovered();
  await restart();
  if (first.kind === "express_receipt") expect(resume().offer).toMatchObject(EXPRESS);
  else expect(resume().checkoutOffer).toMatchObject({ cartId: "cart_1" });
});

it("an Express place that ran out does not take the checkout's file with it", async () => {
  const now = jest.spyOn(Date, "now");
  const start = 1_800_000_000_000;
  now.mockReturnValue(start);
  await killedBehind(EXPRESS);
  await restart();
  now.mockReturnValue(start + 20 * 60 * 1000);
  await killedBehind(CHECKOUT, FILE);
  now.mockReturnValue(start + 31 * 60 * 1000);
  await restart();
  now.mockRestore();
  expect(resume().offer).toBeNull();
  expect(resume().recovered).toMatchObject({ kind: "checkout_receipt", assets: FILE.assets });
  expect(mockClearPending).toHaveBeenCalledTimes(0);
});

it("sign-out clears both", async () => {
  await killedBehind(EXPRESS);
  await restart();
  await killedBehind(CHECKOUT);
  resume().signedOut();
  await settle();
  expect((await AsyncStorage.getAllKeys()).filter((key) => key.includes("pickerResume"))).toEqual([]);
});
