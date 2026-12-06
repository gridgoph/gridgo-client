import AsyncStorage from "@react-native-async-storage/async-storage";

import type { Notification } from "@/lib/api";
import { HELD_READ_MAX_MS, countUnreadGroups, useNotifications } from "@/store/notifications";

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
    const held = [1, 2, 3].map(() => useNotifications.getState().refresh());
    await new Promise((done) => setTimeout(done, 0));
    expect(api.listNotifications).not.toHaveBeenCalled();
    marks.forEach((mark, index) => mark.resolve({ ...row(["a", "b", "c"][index]), read: true }));
    await marking;
    // Every caller is answered by the one read.
    await Promise.all(held);
    expect(api.listNotifications).toHaveBeenCalledTimes(1);
  });

  const badge = () => countUnreadGroups(useNotifications.getState().items, useNotifications.getState().readIds);
  const settle = () => new Promise((done) => setTimeout(done, 0));
  const other = (id: string): Notification => ({ ...row(id), userId: "user_other", orderId: "ord_other" });

  // Review B1: the hold belongs to the account whose batch it is.
  it("never holds the next account's read for the last account's batch", async () => {
    const mark = deferred<Notification>();
    api.markNotificationRead.mockImplementation(() => mark.promise);
    const marking = useNotifications.getState().markManyRead(["a"]);
    useNotifications.getState().setOwner("user_other");
    api.listNotifications.mockResolvedValue({ notifications: [other("x")], snapshot: "x" });
    await useNotifications.getState().refresh();
    expect(api.listNotifications).toHaveBeenCalledTimes(1);
    expect(badge()).toBe(1);
    // The old batch ending reads nothing more for anyone.
    mark.resolve({ ...row("a"), read: true });
    await marking;
    await settle();
    expect(api.listNotifications).toHaveBeenCalledTimes(1);
    expect(badge()).toBe(1);
  });

  it("reads nothing with no owner when the batch ends after sign-out", async () => {
    const mark = deferred<Notification>();
    api.markNotificationRead.mockImplementation(() => mark.promise);
    const marking = useNotifications.getState().markManyRead(["a"]);
    void useNotifications.getState().refresh();
    useNotifications.getState().setOwner(null);
    mark.resolve({ ...row("a"), read: true });
    await marking;
    await settle();
    expect(api.listNotifications).not.toHaveBeenCalled();
    expect(badge()).toBe(0);
  });

  it("reads on its own deadline when the batch hangs, and once more when it ends", async () => {
    jest.useFakeTimers();
    try {
      const mark = deferred<Notification>();
      api.markNotificationRead.mockImplementation(() => mark.promise);
      const marking = useNotifications.getState().markManyRead(["a"]);
      // A foreground return asks for the inbox while the PATCH hangs.
      useNotifications.getState().rebaseline();
      const held = useNotifications.getState().refresh();
      await jest.advanceTimersByTimeAsync(HELD_READ_MAX_MS - 1);
      expect(api.listNotifications).not.toHaveBeenCalled();
      await jest.advanceTimersByTimeAsync(1);
      await held;
      expect(api.listNotifications).toHaveBeenCalledTimes(1);
      // That read was taken mid-batch: the batch's end still reads once.
      mark.resolve({ ...row("a"), read: true });
      await marking;
      await jest.advanceTimersByTimeAsync(0);
      expect(api.listNotifications).toHaveBeenCalledTimes(2);
    } finally {
      jest.useRealTimers();
    }
  });

  it("reads after a rejected PATCH is rolled back, and the badge counts it unread", async () => {
    api.markNotificationRead.mockRejectedValue(new Error("offline"));
    const marking = useNotifications.getState().markManyRead(["a", "b", "c"]);
    const held = useNotifications.getState().refresh();
    await marking;
    await held;
    expect(api.listNotifications).toHaveBeenCalledTimes(1);
    expect(useNotifications.getState().readIds).toEqual([]);
    expect(badge()).toBe(1);
  });

  it("holds through overlapping batches and reads once after the last", async () => {
    const first = deferred<Notification>();
    const second = deferred<Notification>();
    api.markNotificationRead.mockImplementationOnce(() => first.promise).mockImplementationOnce(() => second.promise);
    const one = useNotifications.getState().markManyRead(["a"]);
    const two = useNotifications.getState().markManyRead(["b"]);
    void useNotifications.getState().refresh();
    first.resolve({ ...row("a"), read: true });
    await one;
    await settle();
    expect(api.listNotifications).not.toHaveBeenCalled();
    void useNotifications.getState().refresh();
    second.resolve({ ...row("b"), read: true });
    await two;
    await settle();
    expect(api.listNotifications).toHaveBeenCalledTimes(1);
  });

  // Confirmation of review B1: a held read fires on its deadline (GET A, in
  // flight), the PATCH ends, and the trailing read must not race it. A returns
  // with a new unread card; a later read that fails must not erase it.
  it("runs the batch-end read after the deadline read, and keeps its good snapshot", async () => {
    jest.useFakeTimers();
    try {
      const mark = deferred<Notification>();
      api.markNotificationRead.mockImplementation(() => mark.promise);
      const readA = deferred<{ notifications: Notification[]; snapshot: string }>();
      api.listNotifications.mockImplementationOnce(() => readA.promise).mockRejectedValueOnce(new Error("offline"));
      const marking = useNotifications.getState().markManyRead(["a", "b", "c"]);
      void useNotifications.getState().refresh();
      await jest.advanceTimersByTimeAsync(HELD_READ_MAX_MS);
      expect(api.listNotifications).toHaveBeenCalledTimes(1);
      mark.resolve({ ...row("a"), read: true });
      await marking;
      await jest.advanceTimersByTimeAsync(0);
      // Never two inbox reads at once from the hold.
      expect(api.listNotifications).toHaveBeenCalledTimes(1);
      const fresh = { ...row("d"), orderId: "ord_2" };
      readA.resolve({ notifications: [fresh, ...["a", "b", "c"].map((id) => ({ ...row(id), read: true }))], snapshot: "d" });
      await jest.advanceTimersByTimeAsync(0);
      expect(api.listNotifications).toHaveBeenCalledTimes(2);
      expect(useNotifications.getState().items.map((item) => item.id)).toContain("d");
      expect(badge()).toBe(1);
    } finally {
      jest.useRealTimers();
    }
  });

  it("keeps an older read's good snapshot when a newer read fails", async () => {
    const older = deferred<{ notifications: Notification[]; snapshot: string }>();
    api.listNotifications.mockImplementationOnce(() => older.promise).mockRejectedValueOnce(new Error("offline"));
    useNotifications.setState({ items: [], readIds: [] });
    const first = useNotifications.getState().refresh();
    await useNotifications.getState().refresh();
    older.resolve({ notifications: [row("d")], snapshot: "d" });
    await first;
    expect(useNotifications.getState().items.map((item) => item.id)).toEqual(["d"]);
    expect(badge()).toBe(1);
  });

  // Third confirmation of review B1: the batch-end read queued behind the
  // deadline read belongs to the account that queued it.
  it.each([["switches account", "user_other"], ["signs out", null]] as const)(
    "sends no queued read for the old account when the client %s before the deadline read returns",
    async (_case, next) => {
      jest.useFakeTimers();
      try {
        const mark = deferred<Notification>();
        api.markNotificationRead.mockImplementation(() => mark.promise);
        const readA = deferred<{ notifications: Notification[]; snapshot: string }>();
        api.listNotifications.mockImplementationOnce(() => readA.promise);
        const marking = useNotifications.getState().markManyRead(["a", "b", "c"]);
        void useNotifications.getState().refresh();
        await jest.advanceTimersByTimeAsync(HELD_READ_MAX_MS);
        mark.resolve({ ...row("a"), read: true });
        await marking;
        useNotifications.getState().setOwner(next);
        api.listNotifications.mockResolvedValue({ notifications: [other("x")], snapshot: "x" });
        if (next) await useNotifications.getState().refresh();
        readA.resolve({ notifications: ["a", "b", "c"].map(row), snapshot: "c" });
        await jest.advanceTimersByTimeAsync(0);
        // GET A, then only the new account's own read; nothing after sign-out.
        expect(api.listNotifications).toHaveBeenCalledTimes(next ? 2 : 1);
      } finally {
        jest.useRealTimers();
      }
    },
  );

});
