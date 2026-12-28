import AsyncStorage from "@react-native-async-storage/async-storage";
import { Platform } from "react-native";
import { act, fireEvent, screen } from "@testing-library/react-native";

import * as nativeIntent from "@/app/+native-intent";
import NotFoundScreen from "@/app/+not-found";
import { filesDraft } from "@/lib/pickerResume";
import { useExpress } from "@/store/express";
import { useOrderResume } from "@/store/orderResume";
import { usePendingGroupInvite } from "@/store/pendingGroupInvite";
import { usePendingJoin } from "@/store/pendingJoin";
import { usePickerResume } from "@/store/pickerResume";
import { usePlatformSettings } from "@/store/platformSettings";
import { useSession } from "@/store/session";
import { at, launch, pass, reset, signIn } from "@/test/closedAppLinks";
import { setFlows } from "@/test/flowSwitches";
import { ResumeSlot } from "@/test/pickerResumeHarness";

// Android starts an app it closed in the background with the link that first
// opened it, as if that had been tapped again. And: two links, or a link that
// leads to no page.
const mockTakeResult = jest.fn();
jest.mock("@/lib/expressPicker", () => ({
  ...jest.requireActual("@/lib/expressPicker"),
  androidPicker: () => ({ takeResult: mockTakeResult, clearPending: async () => undefined, discard: async () => undefined }),
}));

const TOKEN = "JVNs_AtGFFDw3w5Xpiq7VL_9aRIdN43OUpd1n6LiyGA";
const ORDER = { request: "ofr_1" };
const OPEN_ORDER = "/services?one=1&requestId=ofr_1";
const os = Platform.OS;

/** The order screen was open when Android closed the app, in the run `link` started. */
async function killedOnOrder(link: string | null) {
  if (link) nativeIntent.redirectSystemPath({ path: link, initial: true });
  useOrderResume.getState().remember({}, "u1", ORDER);
  newProcess();
}
/** What stays is on disk; every link and screen is gone. */
function newProcess() {
  useSession.setState({ user: null });
  const { owner, place, openedBy } = useOrderResume.getState();
  reset();
  useOrderResume.setState({ owner, place, openedBy });
}
async function killedBehindPicker() {
  useSession.setState({ user: { id: "u1" } as never });
  const begun = usePickerResume.getState().begin({ kind: "express_files", draft: filesDraft(useExpress.getState()) });
  await jest.advanceTimersByTimeAsync(100);
  expect(await begun).not.toBeNull();
  newProcess();
  usePickerResume.setState(usePickerResume.getInitialState(), true);
}
const homeWithNotice = { "(tabs)/home": ResumeSlot };

// The first launch loads the whole route tree, which a busy machine does slowly.
jest.setTimeout(20_000);
beforeEach(async () => {
  Platform.OS = "android";
  await AsyncStorage.clear();
  mockTakeResult.mockReset().mockResolvedValue(null);
  usePickerResume.setState(usePickerResume.getInitialState(), true);
  reset();
});
afterEach(() => { Platform.OS = os; });

it.each([["/settings"], ["/order/ord_1"], [`/express/group/join/${TOKEN}`], [`/join/${TOKEN}`], ["/services?requestId=ofr_9"]])(
  "goes back to the order started after %s, not to that link again",
  async (link) => {
    await killedOnOrder(link);
    await launch(link);
    await signIn();
    expect(at()).toBe(OPEN_ORDER);
    expect(usePendingGroupInvite.getState().token ?? usePendingJoin.getState().token).toBeNull();
  },
);

it("never saves the link itself, and forgets its mark with the order", async () => {
  await killedOnOrder(`/join/${TOKEN}`);
  expect(useOrderResume.getState().openedBy).toEqual(expect.any(Number));
  expect(await AsyncStorage.getItem("gridgo.client.orderResume.v1")).not.toContain(TOKEN);
  const screenId = {};
  useOrderResume.getState().remember(screenId, "u1", ORDER);
  useOrderResume.getState().leave(screenId);
  expect(useOrderResume.getState().openedBy).toBeNull();
});

it("opens another link, and leaves the order saved", async () => {
  await killedOnOrder("/settings");
  await launch("/order/ord_1");
  await signIn();
  expect(at()).toBe("/order/ord_1");
  expect(useOrderResume.getState().place).toEqual(ORDER);
});

it("opens a link tapped while Android repeats the old one", async () => {
  await killedOnOrder("/settings");
  await launch("/settings");
  await act(async () => { nativeIntent.redirectSystemPath({ path: "/order/ord_1", initial: false }); });
  await signIn();
  expect(at()).toBe("/order/ord_1");
});

it("opens the same link again when there is nothing to come back to", async () => {
  nativeIntent.redirectSystemPath({ path: "/order/ord_1", initial: true });
  newProcess();
  await launch("/order/ord_1");
  await signIn();
  expect(at()).toBe("/order/ord_1");
});

it("opens the link when the order was started in a run without one", async () => {
  await killedOnOrder(null);
  await launch("/settings");
  await signIn();
  expect(at()).toBe("/settings");
});

it("opens the link for another account than the order's", async () => {
  await killedOnOrder("/settings");
  await launch("/settings");
  await signIn("u2");
  expect(at()).toBe("/settings");
});

it("opens the link on iPhone, which never repeats one", async () => {
  Platform.OS = "ios";
  await killedOnOrder("/settings");
  await launch("/settings");
  await signIn();
  expect(at()).toBe("/settings");
});

it("waits for GRIDGO's settings, and opens the link when orders are off", async () => {
  await killedOnOrder("/settings");
  usePlatformSettings.setState({ settings: null });
  await launch("/settings");
  await signIn();
  expect(at()).toBe("/home");
  await act(async () => setFlows({ one: false }));
  await pass();
  expect(at()).toBe("/settings");
});

it.each([["/settings"], [`/express/group/join/${TOKEN}`], ["/services?requestId=ofr_9"]])(
  "goes back to the step a returned file was for, not to %s",
  async (link) => {
    await killedBehindPicker();
    mockTakeResult.mockResolvedValue({ canceled: false, assets: [{ uri: "file:///picked.pdf", name: "picked.pdf" }] });
    await launch(link, homeWithNotice);
    await signIn();
    expect(at()).toBe("/express");
  },
);

it("opens the link when no file came back", async () => {
  await killedBehindPicker();
  await launch("/settings", homeWithNotice);
  await signIn();
  expect(at()).toBe("/settings");
});

it.each([["/settings", `/join/${TOKEN}`], [`/join/${TOKEN}`, "/settings"], ["/services?requestId=ofr_9", "/settings"]])(
  "after %s and then %s, only the last one opens",
  async (first, last) => {
    await launch(first);
    await act(async () => { nativeIntent.redirectSystemPath({ path: last, initial: false }); });
    await signIn();
    expect(at()).toBe(last);
    expect(useOrderResume.getState().link).toBeNull();
    expect(usePendingJoin.getState().token).toBeNull();
  },
);

it.each([["/order"], ["/settings/extra"]])("leads from %s to Home in one tap", async (link) => {
  await launch(link, { "+not-found": NotFoundScreen });
  await signIn();
  await act(async () => { fireEvent.press(screen.getByText("Go to Home")); });
  await pass();
  expect(at()).toBe("/home");
});
