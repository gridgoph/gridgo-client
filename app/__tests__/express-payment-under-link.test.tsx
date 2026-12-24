import AsyncStorage from "@react-native-async-storage/async-storage";
import { Platform } from "react-native";
import { act, screen } from "@testing-library/react-native";
import { router } from "expo-router";

import { redirectSystemPath } from "@/app/+native-intent";
import * as api from "@/lib/api";
import { resetServerClock } from "@/lib/serverClock";
import { useCart } from "@/store/cart";
import { usePickerResume } from "@/store/pickerResume";
import { useSession } from "@/store/session";
import { acceptedOrder, QR_OPTION, seedRequest } from "@/test/acceptFirstFixtures";
import { at, launch, pass, reset, signIn } from "@/test/closedAppLinks";
import { RESUME_KEY, ResumeSlot } from "@/test/pickerResumeHarness";

// Android closed the app behind the receipt picker, and starts it again with
// the link that first opened it. A payment that is still due goes first.
const mockTake = jest.fn();
jest.mock("@/lib/expressPicker", () => ({
  ...jest.requireActual("@/lib/expressPicker"),
  androidPicker: () => ({ takeResult: mockTake, clearPending: async () => undefined, discard: async () => undefined }),
}));
// The first launch loads the whole route tree, which a busy machine does slowly.
jest.setTimeout(30_000);

const os = Platform.OS;
const order = acceptedOrder([QR_OPTION]);
const EXPRESS = { kind: "express_receipt", orderId: order.id, payBy: order.expressOrder!.payBy, reference: "" };
const CHECKOUT = { kind: "checkout_receipt", cartId: "cart_1", cartVersion: 4, reference: "", askedMinor: null };
const basket = (over: object = {}) =>
  useCart.setState({ hydrated: true, cartId: "cart_1", cart: { id: "cart_1", state: "draft", version: 4, lines: [], ...over } as never });
const card = () => screen.queryByTestId("picker-resume-card");

/** The app was opened by `first`, and closed while the receipt picker was open. */
async function killedAtReceipt(first: string | null, target: object, answer: unknown = null) {
  if (first) redirectSystemPath({ path: first, initial: true });
  useSession.setState({ user: { id: "u1" } as never });
  const begun = usePickerResume.getState().begin(target as never);
  await jest.advanceTimersByTimeAsync(100);
  expect(await begun).not.toBeNull();
  useSession.setState({ user: null });
  reset();
  usePickerResume.setState(usePickerResume.getInitialState(), true);
  mockTake.mockReset().mockResolvedValue(answer);
}
async function comesBack(link: string) {
  await launch(link, { "(tabs)/home": ResumeSlot });
  await signIn();
  await pass();
}

beforeEach(async () => {
  jest.useFakeTimers();
  Platform.OS = "android";
  await AsyncStorage.clear();
  usePickerResume.setState(usePickerResume.getInitialState(), true);
  reset();
  resetServerClock(0, true);
  seedRequest();
  jest.spyOn(api, "getOrder").mockResolvedValue(order);
});
afterEach(() => { Platform.OS = os; jest.restoreAllMocks(); });

it.each([["no answer", null, "did not come through"], ["an unreadable screenshot", { failed: true }, "did not come through"], ["a closed picker", { canceled: true }, "was not added"]])(
  "shows the unpaid Express order after %s", async (_name, answer, line) => {
    await killedAtReceipt("/settings", EXPRESS, answer);
    await comesBack("/settings");
    expect(at()).toBe("/home");
    expect(card()).not.toBeNull();
    expect(screen.getByText(new RegExp(line))).toBeTruthy();
  },
);

it("opens another link, with the payment on Home behind it", async () => {
  await killedAtReceipt("/settings", EXPRESS);
  await comesBack("/order/ord_9");
  expect(at()).toBe("/order/ord_9");
  await act(async () => router.back());
  await pass();
  expect(at()).toBe("/home");
  expect(card()).not.toBeNull();
});

it.each([
  ["time ran out", () => acceptedOrder([QR_OPTION], { payBy: new Date(0).toISOString() })],
  ["it was cancelled", () => acceptedOrder([QR_OPTION], {}, { state: "cancelled" })],
])("opens the link when %s", async (_name, answer) => {
  await killedAtReceipt("/settings", { ...EXPRESS, payBy: null });
  jest.mocked(api.getOrder).mockResolvedValue(answer());
  await comesBack("/settings");
  expect(at()).toBe("/settings");
});

it("opens the link when the saved pay time is already over", async () => {
  await killedAtReceipt("/settings", { ...EXPRESS, payBy: new Date(0).toISOString() });
  await comesBack("/settings");
  expect(at()).toBe("/settings");
  expect(api.getOrder).not.toHaveBeenCalled();
});

it("waits for a slow answer about the payment, and never opens the link over it", async () => {
  await killedAtReceipt("/settings", EXPRESS);
  let answer: (value: api.Order) => void = () => undefined;
  jest.mocked(api.getOrder).mockReturnValue(new Promise((resolve) => { answer = resolve; }));
  await comesBack("/settings");
  expect(at()).toBe("/home");
  await act(async () => answer(order));
  await pass();
  expect(at()).toBe("/home");
  expect(card()).not.toBeNull();
});

it("stays on Home when the payment cannot be checked", async () => {
  await killedAtReceipt("/settings", EXPRESS);
  jest.mocked(api.getOrder).mockRejectedValue(new Error("offline"));
  await comesBack("/settings");
  expect(at()).toBe("/home");
});

it.each([["no answer", null], ["a closed picker", { canceled: true }]])("shows a regular checkout's card after %s", async (_name, answer) => {
  basket();
  await killedAtReceipt("/settings", CHECKOUT, answer);
  await comesBack("/settings");
  expect(at()).toBe("/home");
  expect(card()).not.toBeNull();
});

it("opens another link over a regular checkout", async () => {
  basket();
  await killedAtReceipt("/settings", CHECKOUT);
  await comesBack("/order/ord_9");
  expect(at()).toBe("/order/ord_9");
});

it("opens the link once a regular checkout's basket is an order", async () => {
  basket();
  await killedAtReceipt("/settings", CHECKOUT);
  basket({ state: "checked_out" });
  await comesBack("/settings");
  expect(at()).toBe("/settings");
});

it("still reads a record the released app saved, which names no link", async () => {
  await killedAtReceipt(null, EXPRESS);
  expect(await AsyncStorage.getItem(RESUME_KEY)).not.toContain("openedBy");
  await comesBack("/settings");
  expect(at()).toBe("/settings");
  await act(async () => router.back());
  await pass();
  expect(card()).not.toBeNull();
});
