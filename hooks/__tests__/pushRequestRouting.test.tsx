import { act, renderHook, waitFor } from "@testing-library/react-native";

import { usePushNotifications } from "../usePushNotifications";
import { markNotificationRead } from "@/lib/api";
import { useOrderResume } from "@/store/orderResume";
import { usePlatformSettings } from "@/store/platformSettings";
import { useSession } from "@/store/session";
import { flowSettings } from "@/test/flowSwitches";
import { clearLegalGate } from "@/test/legalGate";

// On a tab with nothing above it: a notice that opens a tab switches to it.
const mockRouter = { push: jest.fn(), navigate: jest.fn(), dismissTo: jest.fn(), canDismiss: () => false };
const mockNative = {
  setNotificationHandler: jest.fn(),
  clearLastNotificationResponseAsync: jest.fn(async () => {}),
  addNotificationResponseReceivedListener: () => ({ remove: jest.fn() }),
  addNotificationReceivedListener: () => ({ remove: jest.fn() }),
  addPushTokenListener: () => ({ remove: jest.fn() }),
  getLastNotificationResponseAsync: jest.fn(),
};
jest.mock("@/lib/api", () => ({ ...jest.requireActual("@/lib/api"), markNotificationRead: jest.fn() }));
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

const load = usePlatformSettings.getState().load;
/** The alert that launched the app, on a phone that holds no switch yet. */
async function launchFrom(row: object, flows: Parameters<typeof flowSettings>[0]) {
  mockNative.getLastNotificationResponseAsync.mockResolvedValue({
    notification: { request: { identifier: "tap", content: { data: { notificationId: "n1", type: "order_flow_update" } } } },
  });
  jest.mocked(markNotificationRead).mockResolvedValue({ id: "n1", type: "order_flow_update", ...row } as never);
  usePlatformSettings.setState({ settings: null, load: jest.fn(async () => flowSettings(flows)) as never });
  const hook = await renderHook(() => usePushNotifications());
  await act(() => new Promise<void>((done) => setTimeout(done, 40)));
  return hook;
}

beforeEach(() => {
  mockRouter.push.mockClear();
  useOrderResume.getState().reset();
  useSession.setState({ user: { id: "client", role: "client" } as never });
  clearLegalGate("client");
});
afterAll(() => usePlatformSettings.setState({ load }));

it.each([
  ["a request in the one flow", { orderFlowRequestId: "ofr_1", oneOrderFlow: true }, { one: true }, "/services?one=1&requestId=ofr_1"],
  ["a big order with the older flow off", { orderFlowRequestId: "ofr_2" }, { one: true, big: true }, "/services?requestId=ofr_2"],
])("opens %s from the alert that launched the app", async (_case, row, flows, path) => {
  const hook = await launchFrom(row, flows);
  await waitFor(() => expect(mockRouter.push).toHaveBeenCalledWith(path));
  expect(mockRouter.push).toHaveBeenCalledTimes(1);
  await hook.unmount();
});

it("does not stack the request the launch already reopened", async () => {
  useOrderResume.getState().remember({}, "client", { request: "ofr_1" });
  const hook = await launchFrom({ orderFlowRequestId: "ofr_1", oneOrderFlow: true }, { one: true });
  expect(markNotificationRead).toHaveBeenCalled();
  expect(mockRouter.push).not.toHaveBeenCalled();
  await hook.unmount();
});

it("never opens a request with both switches off", async () => {
  const hook = await launchFrom({ orderFlowRequestId: "ofr_1", oneOrderFlow: true }, {});
  expect(mockRouter.push).not.toHaveBeenCalledWith(expect.stringContaining("/services"));
  await hook.unmount();
});
