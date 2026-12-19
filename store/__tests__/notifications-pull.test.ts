import AsyncStorage from "@react-native-async-storage/async-storage";

import type { Notification } from "@/lib/api";
import { refreshInboxOnPull, useNotifications } from "@/store/notifications";

jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  listNotifications: jest.fn(),
}));

// eslint-disable-next-line @typescript-eslint/no-require-imports
const api = require("@/lib/api") as { listNotifications: jest.Mock };

type Answer = { notifications: Notification[]; snapshot: string };

beforeEach(async () => {
  await AsyncStorage.clear();
  useNotifications.getState().setOwner(null);
  useNotifications.getState().setOwner("user_client");
  api.listNotifications.mockReset();
});

// Pull to refresh on Alerts is the inbox's own read; a read already out answers the pull.
it("shares a read that is already out, however long it has been out", async () => {
  jest.useFakeTimers();
  try {
    let answer: (value: Answer) => void = () => undefined;
    api.listNotifications.mockReturnValueOnce(new Promise<Answer>((done) => (answer = done)));
    const focus = useNotifications.getState().refresh();
    jest.advanceTimersByTime(5_000);
    const pull = refreshInboxOnPull();
    expect(api.listNotifications).toHaveBeenCalledTimes(1);
    answer({ notifications: [], snapshot: "s" });
    await Promise.all([focus, pull]);
  } finally {
    jest.useRealTimers();
  }
});

it("reads the inbox when nothing is out", async () => {
  api.listNotifications.mockResolvedValue({ notifications: [], snapshot: "s" });
  await refreshInboxOnPull();
  await refreshInboxOnPull();
  expect(api.listNotifications).toHaveBeenCalledTimes(2);
});
