import * as api from "@/lib/api";
import { usePrivacyRequests } from "@/store/privacyRequests";
import { useSession } from "@/store/session";

const store = usePrivacyRequests.getState;
const user = { id: "review-a", role: "client" as const, name: "QA", email: "a@example.test" };
const row: api.PrivacyRequest = {
  id: "a", status: "pending", kind: "access", details: "QA",
  requestedAt: "2026-01-02", dueAt: "2026-01-09",
};

beforeEach(() => {
  useSession.setState({ user, signingOut: false });
  store().reset();
});

afterEach(() => jest.restoreAllMocks());

it("drops history synchronously and ignores a late list or confirmation on account change", async () => {
  jest.spyOn(api, "listPrivacyRequests").mockResolvedValue([row]);
  jest.spyOn(api, "createPrivacyRequest").mockResolvedValue(row);
  await store().load();
  expect(store().requests).toEqual([row]);
  const read = store().load();
  const send = store().send("access");
  useSession.setState({ user: { ...user, id: "review-b" } });
  expect(store().requests).toEqual([]);
  await read;
  expect(await send).toBeNull();
  expect(store()).toMatchObject({ requests: [], sent: null, status: "idle", sending: false, error: null });
});

it("ignores an old error and does not unlock the next person's request", async () => {
  jest.spyOn(api, "createPrivacyRequest").mockRejectedValueOnce(new Error("offline"));
  const send = store().send("access");
  useSession.setState({ signingOut: true });
  usePrivacyRequests.setState({ sending: true });
  await send;
  expect(store()).toMatchObject({ sending: true, error: null });
});

it("backing out retires the confirmation, and keeps in-flight submission exclusive", async () => {
  const create = jest.spyOn(api, "createPrivacyRequest").mockResolvedValue(row);
  const send = store().send("access");
  store().clearSend();
  const repeat = store().send("correction", "Second form");
  await Promise.all([send, repeat]);
  expect(create).toHaveBeenCalledTimes(1);
  expect(store()).toMatchObject({ requests: [row], sent: null, sending: false, status: "ready" });
});

it("keeps a failed refresh distinguishable from an up-to-date list and recovers", async () => {
  jest.spyOn(api, "listPrivacyRequests").mockResolvedValueOnce([row])
    .mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce([]);
  await store().load();
  await store().load();
  expect(store()).toMatchObject({ status: "failed", requests: [row] });
  await store().load();
  expect(store()).toMatchObject({ status: "ready", requests: [] });
});
