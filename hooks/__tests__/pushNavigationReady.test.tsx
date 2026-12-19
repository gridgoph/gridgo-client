import { Linking, Platform } from "react-native";
import { act, renderHook, waitFor } from "@testing-library/react-native";
import { usePushNotifications } from "../usePushNotifications";
import { getOrder } from "@/lib/api";
import { useLegalConsent } from "@/store/legalConsent";
import { clearLegalGate } from "@/test/legalGate";
import { useSession } from "@/store/session";
// On a tab with nothing above it: a notice that opens a tab switches to it.
const mockRouter = { push: jest.fn(), navigate: jest.fn(), dismissTo: jest.fn(), canDismiss: () => false };
let mockSegments = ["(auth)", "login"];
type PushResponse = { notification: { request: { identifier: string; content: { data: unknown; title?: string } } } };
let mockTap: (value: PushResponse) => void;
const mockNative = {
  setNotificationHandler: jest.fn(),
  clearLastNotificationResponseAsync: jest.fn(async () => {}),
  addNotificationResponseReceivedListener: (listener: typeof mockTap) => {
    mockTap = listener;
    return { remove: jest.fn() };
  },
  addNotificationReceivedListener: () => ({ remove: jest.fn() }),
  addPushTokenListener: () => ({ remove: jest.fn() }),
  getLastNotificationResponseAsync: jest.fn(),
};
jest.mock("@/lib/api", () => ({getOrder:jest.fn(async()=>({id:"order1"})),onUnauthorized:jest.fn()}));
jest.mock("expo-router", () => ({
  useRouter: () => mockRouter,
  useRootNavigationState: () => ({ key: "root" }),
  useSegments: () => mockSegments,
}));
jest.mock("@/store/push", () => ({
  getNotificationsNative: () => mockNative,
  pushSupported: () => true,
  usePush: {
    getState: () => ({
      registerIfGranted: jest.fn(async () => {}),
      release: jest.fn(),
    }),
  },
}));
function response(identifier: string, orderId: string) {
  return { notification: { request: { identifier, content: {
    data: { notificationId: identifier, type: "payment_confirmed", orderId },
  } } } };
}

beforeEach(() => {
  mockRouter.push.mockClear();
  mockNative.clearLastNotificationResponseAsync.mockClear();
  mockSegments = ["(auth)", "login"];
  mockNative.getLastNotificationResponseAsync.mockReset().mockResolvedValue(response("cold-tap", "order1"));
  jest.mocked(getOrder).mockReset().mockResolvedValue({ id: "order1" } as never);
  useSession.setState({ user: null });
  clearLegalGate("client");
});

it("retains a cold tap until the authenticated navigation tree has actually mounted", async () => {
  useSession.setState({ user: null });
  const view = await renderHook(() => usePushNotifications());
  await act(async () => {
    await Promise.resolve();
  });
  expect(mockRouter.push).not.toHaveBeenCalled();
  await act(async () => {
    useSession.setState({ user: { id: "client", role: "client" } as never });
  });
  expect(mockRouter.push).not.toHaveBeenCalled();
  mockSegments = ["(tabs)", "home"];
  await view.rerender({});
  await waitFor(() =>
    expect(mockRouter.push).toHaveBeenCalledWith("/order/order1"),
  );
  expect(mockRouter.push).toHaveBeenCalledTimes(1);
  await view.unmount();
});

it.each([
  [false, false],
  [false, true],
  [true, false],
  [true, true],
])("keeps the latest tap when an older lookup finishes: deferred=%s failure=%s", async (deferred, fails) => {
  mockNative.getLastNotificationResponseAsync.mockResolvedValue(null);
  let finish!: () => void;
  let fail!: (error: Error) => void;
  jest.mocked(getOrder).mockImplementationOnce(() => new Promise((resolve, reject) => {
    finish = () => resolve({ id: "order-a" } as never);
    fail = reject;
  }));
  if (!deferred) {
    mockSegments = ["(tabs)", "home"];
    useSession.setState({ user: { id: "client", role: "client" } as never });
  }
  const hook = await renderHook(() => usePushNotifications());
  await act(async () => { mockTap(response("tap-a", "order-a")); });
  if (deferred) {
    await act(async () => {
      useSession.setState({ user: { id: "client", role: "client" } as never });
    });
    mockSegments = ["(tabs)", "home"];
    await hook.rerender({});
  }
  await waitFor(() => expect(getOrder).toHaveBeenCalledWith("order-a"));
  await act(async () => { mockTap(response("tap-b", "order-b")); });
  await waitFor(() => expect(mockRouter.push).toHaveBeenCalledWith("/order/order-b"));
  await act(async () => {
    if (fails) fail(new Error("Old lookup failed"));
    else finish();
  });
  expect(mockRouter.push.mock.calls).toEqual([["/order/order-b"]]);
  await hook.unmount();
});

it("does not let delayed launch-response replay replace a live tap", async () => {
  let finish!: (value: ReturnType<typeof response>) => void;
  mockNative.getLastNotificationResponseAsync.mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
  mockSegments = ["(tabs)", "home"];
  useSession.setState({ user: { id: "client", role: "client" } as never });
  const hook = await renderHook(() => usePushNotifications());
  await act(async () => { mockTap(response("live", "latest")); });
  await act(async () => { finish(response("old-launch", "old")); });
  await waitFor(() => expect(mockRouter.push.mock.calls).toEqual([["/order/latest"]]));
  expect(getOrder).not.toHaveBeenCalledWith("old");
  await hook.unmount();
});


it.each(["cold start", "background"])("opens release download while signed out from %s", async mode => {
  // The APK notice opens the download only on a side-loaded Android install.
  const os = jest.replaceProperty(Platform, "OS", "android");
  const open = jest.spyOn(Linking, "openURL").mockResolvedValue(undefined);
  const release = { notification: { request: { identifier: "release-tap", content: {
    title: "GRIDGO Client 1.0.123 is ready", data: { type: "announcement" },
  } } } };
  mockNative.getLastNotificationResponseAsync.mockResolvedValue(mode === "cold start" ? release : null);
  const view = await renderHook(() => usePushNotifications());
  if (mode === "background") await act(async () => { mockTap(release); mockTap(release); });
  await waitFor(() => expect(open).toHaveBeenCalledWith("https://gridgo.talasora.com/downloads/gridgo-client.apk"));
  expect(open).toHaveBeenCalledTimes(1);
  expect(mockNative.clearLastNotificationResponseAsync).toHaveBeenCalledTimes(1);
  expect(mockRouter.push).not.toHaveBeenCalled();
  await view.unmount();
  open.mockRestore();
  os.restore();
});

it.each(["background", "cold start"])("retains a %s tap through consent recovery until the destination opens", async (mode) => {
  const tap = response("consent-tap", "waiting-order");
  if (mode === "background") {
    useSession.setState({ user: { id: "client", role: "client" } as never });
  }
  useLegalConsent.getState().reset();
  mockSegments = ["legal", "review"];
  mockNative.getLastNotificationResponseAsync.mockResolvedValue(mode === "cold start" ? tap : null);
  const hook = await renderHook(() => usePushNotifications());
  await act(async () => {
    if (mode === "cold start") useSession.setState({ user: { id: "client", role: "client" } as never });
    useLegalConsent.setState({ userId: "client", status: "unavailable" });
    mockTap(tap);
  });
  expect(getOrder).not.toHaveBeenCalled();
  expect(mockNative.clearLastNotificationResponseAsync).not.toHaveBeenCalled();
  await act(() => clearLegalGate("client"));
  expect(mockRouter.push).not.toHaveBeenCalled();
  mockSegments = ["(tabs)", "home"];
  await hook.rerender({});
  await waitFor(() => expect(mockRouter.push.mock.calls).toEqual([["/order/waiting-order"]]));
  await act(() => mockTap(tap));
  expect(getOrder).toHaveBeenCalledTimes(1);
  expect(mockNative.clearLastNotificationResponseAsync).toHaveBeenCalledTimes(1);
  await hook.unmount();
});

it("retains a tap when consent closes while its order lookup is in flight", async () => {
  mockNative.getLastNotificationResponseAsync.mockResolvedValue(null);
  mockSegments = ["(tabs)", "home"];
  useSession.setState({ user: { id: "client", role: "client" } as never });
  let finish!: () => void;
  jest.mocked(getOrder).mockImplementationOnce(() => new Promise((resolve) => {
    finish = () => resolve({ id: "order1" } as never);
  }));
  const hook = await renderHook(() => usePushNotifications());
  await act(() => mockTap(response("mid-read", "order1")));
  await waitFor(() => expect(getOrder).toHaveBeenCalledTimes(1));
  await act(() => useLegalConsent.setState({ status: "blocked" }));
  await act(() => finish());
  expect(mockRouter.push).not.toHaveBeenCalled();
  expect(mockNative.clearLastNotificationResponseAsync).not.toHaveBeenCalled();
  await act(() => clearLegalGate("client"));
  await waitFor(() => expect(mockRouter.push.mock.calls).toEqual([["/order/order1"]]));
  await hook.unmount();
});
