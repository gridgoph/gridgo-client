import AsyncStorage from "@react-native-async-storage/async-storage";

import { setLiveOwner } from "@/lib/live";
import { useCart } from "@/store/cart";
import { usePickerResume } from "@/store/pickerResume";

/** A regular checkout's receipt, after Android ended the app behind its picker. */

const mockPicker = {
  pick: jest.fn(),
  takeResult: jest.fn(),
  clearPending: jest.fn(async () => undefined),
  discard: jest.fn(async () => undefined),
};
let mockAndroid = true;
jest.mock("@/lib/expressPicker", () => ({
  ...jest.requireActual("@/lib/expressPicker"),
  androidPicker: () => (mockAndroid ? mockPicker : null),
  clearPendingPicks: () => void mockPicker.clearPending(),
  discardPickerCopy: (uri?: string) => { if (uri) void (mockPicker.discard as jest.Mock)(uri); },
}));
jest.mock("@/lib/api", () => ({ ...jest.requireActual("@/lib/api"), getOrder: jest.fn() }));

const KEY = "gridgo.client.pickerResume.checkout.v1";
const URI = "file:///data/cache/gridgo-picker/pick1.tmp";
const FILE = { canceled: false, assets: [{ uri: URI, name: "receipt.png", mimeType: "image/png", size: 2048 }] };
const TARGET = { kind: "checkout_receipt", cartId: "cart_1", cartVersion: 4, reference: "7310000130001", askedMinor: 61100, qrMinor: 60000 } as const;

const resume = () => usePickerResume.getState();
const stored = () => AsyncStorage.getItem(KEY);
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const basket = (over: Record<string, unknown> = {}) =>
  useCart.setState({ hydrated: true, cartId: "cart_1", cart: { id: "cart_1", state: "draft", version: 4, lines: [], ...over } as never });

function signIn(owner: string | null) {
  setLiveOwner(owner);
  resume().setOwner(owner);
}

/** The picker opens, Android ends the process, and `owner` is signed in on the next launch. */
async function killed(answer: unknown, owner = "u1") {
  mockPicker.takeResult.mockReset().mockResolvedValueOnce(answer).mockResolvedValue(null);
  const attempt = (await resume().begin(TARGET)) as string;
  resume().launched(attempt);
  signIn(null);
  usePickerResume.setState({ owner: null, attempt: null, offer: null, offerOrder: null, recovered: null, checkout: null, checkoutOffer: null });
  useCart.setState({ cart: null });
  signIn(owner);
  await resume().load();
}

beforeEach(async () => {
  mockAndroid = true;
  await AsyncStorage.clear();
  signIn(null);
  basket();
  signIn("u1");
  mockPicker.discard.mockClear();
});

it("hands the file, the typed reference and the amount back to the same basket, once", async () => {
  await killed(FILE);
  // Not before GRIDGO has answered for the basket.
  expect(resume().openRecovered()).toBeNull();
  expect(await stored()).not.toBeNull();

  basket();
  expect(resume().openRecovered()).toMatchObject({ kind: "checkout_receipt", cartId: "cart_1" });
  expect(resume().takeCheckout("cart_2")).toBeNull();
  expect(resume().takeCheckout("cart_1")).toMatchObject({ reference: "7310000130001", askedMinor: 61100, assets: FILE.assets });
  expect(resume().takeCheckout("cart_1")).toBeNull();
  await settle();
  expect(await stored()).toBeNull();
});

it.each([
  ["another basket", () => useCart.setState({ cartId: "cart_2", cart: { id: "cart_2", state: "draft", version: 4, lines: [] } as never })],
  ["a placed order", () => useCart.getState().clear()],
  ["a basket already checked out", () => basket({ state: "checked_out" })],
])("gives nothing to %s, and forgets it", async (_name, move) => {
  await killed(FILE);
  move();
  expect(resume().openRecovered()).toBeNull();
  expect(resume()).toMatchObject({ recovered: null, checkout: null, checkoutOffer: null });
  expect(mockPicker.discard).toHaveBeenCalledWith(URI);
  await settle();
  expect(await stored()).toBeNull();
});

it("gives a changed basket no file, reference or amount, only the word to add it again", async () => {
  await killed(FILE);
  basket({ version: 5 });
  resume().openRecovered();
  expect(resume().takeCheckout("cart_1")).toMatchObject({ assets: [], reference: "", askedMinor: null });
  expect(mockPicker.discard).toHaveBeenCalledWith(URI);
});

it("drops the hand-over when the order is placed before checkout takes it", async () => {
  await killed(FILE);
  basket();
  resume().openRecovered();
  useCart.getState().clear();
  expect(resume().checkout).toBeNull();
});

it.each([
  ["nothing came back", null, true],
  ["the picker was closed", { canceled: true }, true],
  ["an older build has no picker of its own", null, false],
])("offers the way back when %s", async (_name, answer, android) => {
  mockAndroid = android;
  await killed(answer);
  basket();
  expect(resume().recovered).toBeNull();
  expect(resume().checkoutOffer).toMatchObject({ kind: "checkout_receipt", cartId: "cart_1" });
  expect(await resume().claimCheckout()).toBe(true);
  expect(resume().takeCheckout("cart_1")).toMatchObject({ assets: [], reference: "7310000130001" });
  expect(await stored()).toBeNull();
});

it("a basket changed under the offer clears what was saved, and the offer still opens checkout", async () => {
  await killed(null);
  basket();
  basket({ version: 5 });
  await settle();
  expect(await stored()).toBeNull();
  expect(await resume().claimCheckout()).toBe(true);
  expect(resume().checkout).toMatchObject({ reference: "", assets: [] });
});

it("an offer goes when the order is placed", async () => {
  await killed(null);
  basket();
  useCart.getState().clear();
  await settle();
  expect(resume().checkoutOffer).toBeNull();
  expect(await stored()).toBeNull();
});

it("a file Android could not read still brings the client back to be told", async () => {
  await killed({ failed: true });
  basket();
  expect(resume().openRecovered()).toMatchObject({ assets: [], reference: "7310000130001" });
});

it("never reaches another account, and goes on sign-out", async () => {
  await killed(FILE, "u2");
  basket();
  expect(resume()).toMatchObject({ recovered: null, checkoutOffer: null });
  expect(await stored()).toBeNull();

  signIn("u1");
  await killed(FILE);
  resume().signedOut();
  await settle();
  expect(resume()).toMatchObject({ recovered: null, checkoutOffer: null, checkout: null });
  expect(await stored()).toBeNull();
});

it("expires after thirty minutes, on disk and in hand", async () => {
  await killed(FILE);
  basket();
  const later = jest.spyOn(Date, "now").mockReturnValue(Date.now() + 31 * 60 * 1000);
  expect(resume().openRecovered()).toBeNull();
  expect(resume().checkout).toBeNull();
  later.mockRestore();
  expect(mockPicker.discard).toHaveBeenCalledWith(URI);
});
