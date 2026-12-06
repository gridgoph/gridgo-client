import AsyncStorage from "@react-native-async-storage/async-storage";

import type { Notification } from "@/lib/api";
import { useNotifications } from "@/store/notifications";

jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  listNotifications: jest.fn(),
  markNotificationRead: jest.fn(),
}));

// eslint-disable-next-line @typescript-eslint/no-require-imports
const api = require("@/lib/api") as { listNotifications: jest.Mock; markNotificationRead: jest.Mock };

const row = (id: string): Notification => ({
  id,
  userId: "user_client",
  type: "order_state_changed",
  orderId: "ord_1",
  orderTitle: "Docs",
  orderState: "production",
  title: "Printing",
  body: "The shop is printing.",
  read: false,
  at: "2026-12-06T04:36:00.000Z",
});

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => (resolve = done));
  return { promise, resolve };
}

// Dev end-to-end run, 6 Dec: opening one card sent a PATCH per row, and the
// invalidation each PATCH raised read the whole inbox again — 25 reads of
// GET /notifications in about a second, each queued behind the last.
describe("inbox reads", () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
    useNotifications.getState().setOwner(null);
    useNotifications.getState().setOwner("user_client");
    api.listNotifications.mockReset();
    api.markNotificationRead.mockReset();
    const items = ["a", "b", "c"].map(row);
    api.listNotifications.mockResolvedValue({ notifications: items, snapshot: "c" });
    useNotifications.setState({ items, readIds: [], snapshot: "c", loading: false, error: null });
  });

  it("waits for this phone's own mark-read batch, then reads once", async () => {
    const marks = ["a", "b", "c"].map(() => deferred<Notification>());
    let next = 0;
    api.markNotificationRead.mockImplementation(() => marks[next++].promise);
    const marking = useNotifications.getState().markManyRead(["a", "b", "c"]);
    // One invalidation per PATCH, as the stream sends them.
    await useNotifications.getState().refresh();
    await useNotifications.getState().refresh();
    await useNotifications.getState().refresh();
    expect(api.listNotifications).not.toHaveBeenCalled();
    marks.forEach((mark, index) => mark.resolve({ ...row(["a", "b", "c"][index]), read: true }));
    await marking;
    await new Promise((done) => setTimeout(done, 0));
    expect(api.listNotifications).toHaveBeenCalledTimes(1);
  });

});
