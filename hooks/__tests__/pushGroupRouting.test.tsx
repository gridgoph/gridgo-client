import { usePlatformSettings } from "@/store/platformSettings";
import { act, renderHook, waitFor } from "@testing-library/react-native";

import { usePushNotifications } from "../usePushNotifications";
import { getExpressGroup, markNotificationRead } from "@/lib/api";
import { clearLegalGate } from "@/test/legalGate";
import { useSession } from "@/store/session";

/**
 * Group order pushes (gridgo-api#415). The push names no group, so a tap reads
 * the Alert back for its `groupId` and opens that group — or the inbox when
 * the person can no longer read it (removed, or the group is gone).
 */

// On a tab with nothing above it: a notice that opens a tab switches to it.
const mockRouter = { push: jest.fn(), navigate: jest.fn(), dismissTo: jest.fn(), canDismiss: () => false };
type PushResponse = { notification: { request: { identifier: string; content: { data: unknown } } } };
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
  getLastNotificationResponseAsync: jest.fn(async () => null),
};
jest.mock("@/lib/api", () => ({
  getExpressGroup: jest.fn(),
  getOrder: jest.fn(),
  markNotificationRead: jest.fn(),
  onUnauthorized: jest.fn(),
}));
jest.mock("expo-router", () => ({
  useRouter: () => mockRouter,
  useRootNavigationState: () => ({ key: "root" }),
  useSegments: () => ["(tabs)", "home"],
}));
jest.mock("@/store/push", () => ({
  getNotificationsNative: () => mockNative,
  pushSupported: () => true,
  usePush: { getState: () => ({ registerIfGranted: jest.fn(async () => {}) }) },
}));

const tap = (identifier: string): PushResponse => ({
  notification: { request: { identifier, content: { data: { notificationId: "n-group", type: "group_on_the_way", orderId: "ord1" } } } },
});

beforeEach(() => {
  mockRouter.push.mockClear();
  mockRouter.navigate.mockClear();
  jest.mocked(markNotificationRead).mockReset().mockResolvedValue({ id: "n-group", type: "group_on_the_way", groupId: "grp_1" } as never);
  jest.mocked(getExpressGroup).mockReset().mockResolvedValue({ id: "grp_1" } as never);
  useSession.setState({ user: { id: "client", role: "client" } as never });
  clearLegalGate("client");
});

it("reads a group push back and opens that group's shared tracking", async () => {
  const hook = await renderHook(() => usePushNotifications());
  await act(async () => { mockTap(tap("a")); });
  await waitFor(() => expect(mockRouter.push).toHaveBeenCalledWith("/express/group/grp_1"));
  expect(markNotificationRead).toHaveBeenCalledWith("n-group");
  expect(getExpressGroup).toHaveBeenCalledWith("grp_1");
  await hook.unmount();
});

it("opens the inbox when the person can no longer read the group", async () => {
  jest.mocked(getExpressGroup).mockRejectedValue(new Error("group_membership_required"));
  const hook = await renderHook(() => usePushNotifications());
  await act(async () => { mockTap(tap("b")); });
  await waitFor(() => expect(mockRouter.navigate).toHaveBeenCalledWith("/(tabs)/notifications"));
  await hook.unmount();
});

it("resolves an order flow push by its inbox ID", async () => {
  usePlatformSettings.setState({ settings: { newOrderFlow: { enabled: true } } as never });
  jest.mocked(markNotificationRead).mockResolvedValue({ type: "order_flow_update", orderFlowRequestId: "req" } as never);
  const hook = await renderHook(() => usePushNotifications());
  await act(async () => {
    mockTap({ notification: { request: { identifier: "offer", content: { data: { type: "order_flow_update", notificationId: "notice" } } } } });
  });
  await waitFor(() => expect(mockRouter.push).toHaveBeenCalledWith("/services?requestId=req"));
  expect(markNotificationRead).toHaveBeenCalledWith("notice");
  await hook.unmount();
});

it("checks again when a request push arrives after the switch was off", async () => {
  const { load } = usePlatformSettings.getState();
  const refresh = jest.fn().mockResolvedValue({ newOrderFlow: { enabled: true } });
  usePlatformSettings.setState({ settings: { newOrderFlow: { enabled: false } } as never, load: refresh });
  jest.mocked(markNotificationRead).mockResolvedValue({ type: "order_flow_update", orderFlowRequestId: "req" } as never);
  const hook = await renderHook(() => usePushNotifications());
  try {
    await act(async () => {
      mockTap({ notification: { request: { identifier: "enabled", content: { data: { type: "order_flow_update", notificationId: "notice" } } } } });
    });
    await waitFor(() => expect(refresh).toHaveBeenCalledWith({ refresh: true }));
    await waitFor(() => expect(mockRouter.push).toHaveBeenCalledWith("/services?requestId=req"));
  } finally {
    await hook.unmount();
    usePlatformSettings.setState({ load, settings: null });
  }
});
