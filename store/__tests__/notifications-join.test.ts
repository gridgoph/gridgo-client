import AsyncStorage from "@react-native-async-storage/async-storage";

import type { Notification } from "@/lib/api";
import { useNotifications } from "@/store/notifications";

jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  listNotifications: jest.fn(),
}));

// eslint-disable-next-line @typescript-eslint/no-require-imports
const api = require("@/lib/api") as { listNotifications: jest.Mock };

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

// UX review, 19 Dec: landing on Home after sign-in sent GET /notifications
// twice, once for Home and once for the live stream starting.
describe("inbox reads as the app opens", () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
    useNotifications.getState().setOwner(null);
    useNotifications.getState().setOwner("user_client");
    api.listNotifications.mockReset();
  });

  it("answers two opening reads with one request", async () => {
    const answer = deferred<{ notifications: Notification[]; snapshot: string }>();
    api.listNotifications.mockReturnValue(answer.promise);
    const home = useNotifications.getState().refresh({ joinPending: true });
    const stream = useNotifications.getState().refresh({ joinPending: true });
    expect(api.listNotifications).toHaveBeenCalledTimes(1);
    answer.resolve({ notifications: [row("a")], snapshot: "a" });
    await Promise.all([home, stream]);
    expect(useNotifications.getState().items.map((item) => item.id)).toEqual(["a"]);
    // The shared read is over: the next opening read is its own.
    api.listNotifications.mockResolvedValue({ notifications: [row("a"), row("b")], snapshot: "b" });
    await useNotifications.getState().refresh({ joinPending: true });
    expect(api.listNotifications).toHaveBeenCalledTimes(2);
  });

  it("never shares a read asked for by a notice or a hint", async () => {
    const first = deferred<{ notifications: Notification[]; snapshot: string }>();
    const second = deferred<{ notifications: Notification[]; snapshot: string }>();
    api.listNotifications.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    const opening = useNotifications.getState().refresh({ joinPending: true });
    // A notification arrived: its read must be newer than the one already out.
    const told = useNotifications.getState().refresh();
    expect(api.listNotifications).toHaveBeenCalledTimes(2);
    second.resolve({ notifications: [row("a"), row("b")], snapshot: "b" });
    first.resolve({ notifications: [row("a")], snapshot: "a" });
    await Promise.all([opening, told]);
    // The older answer does not replace the newer one.
    expect(useNotifications.getState().items.map((item) => item.id)).toEqual(["a", "b"]);
  });

  it("does not share a read that has been out for a while", async () => {
    jest.useFakeTimers();
    try {
      const stuck = deferred<{ notifications: Notification[]; snapshot: string }>();
      api.listNotifications.mockReturnValueOnce(stuck.promise);
      void useNotifications.getState().refresh({ joinPending: true });
      jest.advanceTimersByTime(2_001);
      api.listNotifications.mockResolvedValueOnce({ notifications: [row("a")], snapshot: "a" });
      await useNotifications.getState().refresh({ joinPending: true });
      expect(api.listNotifications).toHaveBeenCalledTimes(2);
    } finally {
      jest.useRealTimers();
    }
  });
});
