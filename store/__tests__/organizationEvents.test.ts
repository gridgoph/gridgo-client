import * as appApi from "@/lib/api";
import { saveSignedInFile } from "@/lib/fileSave";
import * as events from "@/lib/organizationMembersApi";
import { packFileName, useOrganizationEvents } from "@/store/organizationEvents";
import { useSession } from "@/store/session";
import { EVENT, ORG_USER, PARTNERSHIP } from "@/test/organizationMembers";

jest.mock("@/lib/organizationMembersApi");
jest.mock("@/lib/fileSave", () => ({ ...jest.requireActual("@/lib/fileSave"), saveSignedInFile: jest.fn() }));

const api = jest.mocked(events);
const save = jest.mocked(saveSignedInFile);
const store = () => useOrganizationEvents.getState();
const refused = (status: number, body: object) => new appApi.ApiError(status, body);

beforeEach(() => {
  Object.values(api).forEach((fn) => jest.isMockFunction(fn) && fn.mockReset());
  save.mockReset();
  useSession.setState({ user: ORG_USER, source: "clerk", loading: false, error: null, signingOut: false });
  store().reset();
  api.listOrganizationEvents.mockResolvedValue(PARTNERSHIP.events);
  api.getPartnership.mockResolvedValue(PARTNERSHIP);
});

it("creates an event with its orders", async () => {
  store().startForm(null);
  store().setName("  Sample Week ");
  store().togglePicked("ord_1");
  api.createOrganizationEvent.mockResolvedValue(EVENT);
  expect(await store().save()).toBe("ev_1");
  expect(api.createOrganizationEvent).toHaveBeenCalledWith("Sample Week", ["ord_1"]);
});

it("edits with the version it read", async () => {
  store().startForm(EVENT);
  store().togglePicked("ord_3ff0128e105b");
  api.updateOrganizationEvent.mockResolvedValue(EVENT);
  await store().save();
  expect(api.updateOrganizationEvent).toHaveBeenCalledWith("ev_1", {
    expectedVersion: 2,
    name: "Sample Week",
    orderIds: ["ord_3ff0128e105a"],
  });
});

it("unticks an order that is already in another event", async () => {
  store().startForm(null);
  store().setName("Sports Day");
  store().togglePicked("ord_1");
  store().togglePicked("ord_2");
  api.createOrganizationEvent.mockRejectedValue(refused(409, { error: "event_order_already_recorded", orderIds: ["ord_1"] }));
  expect(await store().save()).toBeNull();
  expect(store()).toMatchObject({ picked: ["ord_2"], taken: ["ord_1"] });
  expect(store().saveError).toMatch(/already in another event/);
});

it("offers only orders an event can hold", async () => {
  jest.spyOn(appApi, "listOrders").mockResolvedValue([
    { id: "a", state: "completed" },
    { id: "b", state: "cancelled" },
    { id: "c", state: "draft" },
  ] as unknown as appApi.Order[]);
  await store().loadOrders();
  expect(store().orders.map((order) => order.id)).toEqual(["a"]);
});

it("deletes the grouping", async () => {
  useOrganizationEvents.setState({ event: EVENT, list: PARTNERSHIP.events });
  api.deleteOrganizationEvent.mockResolvedValue(undefined);
  expect(await store().remove()).toBe(true);
  expect(api.deleteOrganizationEvent).toHaveBeenCalledWith("ev_1", 2);
  expect(store().event).toBeNull();
});

it("says what came of a pack, and never claims a file it did not get", async () => {
  api.eventPackRequest.mockResolvedValue({ url: "https://api.example/pack", headers: {} });
  save.mockResolvedValueOnce({ kind: "saved", message: "Downloaded sample-week-statement.pdf." });
  await store().pack(EVENT, "pdf");
  expect(save).toHaveBeenCalledWith({ url: "https://api.example/pack", headers: {} }, "sample-week-statement.pdf", "application/pdf", expect.any(Function));
  expect(store().packNotice).toEqual({ id: "ev_1", tone: "success", message: "Downloaded sample-week-statement.pdf." });
  save.mockResolvedValueOnce({ kind: "refused", status: 500, body: "" });
  await store().pack(EVENT, "csv");
  expect(store().packNotice?.tone).toBe("error");
  save.mockRejectedValueOnce(new Error("offline"));
  await store().pack(EVENT, "csv");
  expect(store().packNotice?.message).toMatch(/Check your connection/);
  expect(store().packing).toBeNull();
});

it("discards an event file and its notice on a session change", async () => {
  api.eventPackRequest.mockResolvedValue({ url: "https://api.example/pack", headers: {} });
  save.mockImplementationOnce(async () => {
    useSession.setState({ user: null });
    return { kind: "saved", message: "Old download" };
  });
  await store().pack(EVENT, "pdf");
  expect(save.mock.calls[0][3]()).toBe(false);
  expect(store()).toMatchObject({ packing: null, packNotice: null });
});

it("names the file for the event", () => {
  expect(packFileName("Sample Week 2026!", "csv")).toBe("sample-week-2026-statement.csv");
  expect(packFileName("節", "pdf")).toBe("event-statement.pdf");
});

it("keeps a deleted event closed when an earlier read arrives", async () => {
  store().startForm(EVENT);
  let finish!: (event: typeof EVENT) => void;
  api.getOrganizationEvent.mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
  const reading = store().open(EVENT.id);
  api.deleteOrganizationEvent.mockResolvedValueOnce(undefined);
  expect(await store().remove()).toBe(true);
  finish(EVENT);
  await reading;
  expect(store().event).toBeNull();
});

it("does not overwrite a different event opened during a save", async () => {
  store().startForm(EVENT);
  let finish!: (event: typeof EVENT) => void;
  api.updateOrganizationEvent.mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
  const saving = store().save();
  const other = { ...EVENT, id: "other", name: "Different event" };
  store().startForm(other);
  finish(EVENT);
  expect(await saving).toBeNull();
  expect(store()).toMatchObject({ event: other, name: other.name, saving: false });
});

it("does not restore a previous officer's deletion error after an account change", async () => {
  store().startForm(EVENT);
  api.deleteOrganizationEvent.mockRejectedValueOnce(refused(409, { error: "organization_event_stale" }));
  api.getOrganizationEvent.mockImplementationOnce(async () => {
    useSession.setState({ user: null });
    return EVENT;
  });
  expect(await store().remove()).toBe(false);
  expect(store()).toMatchObject({ event: null, deleteError: null });
});

it("never turns an edit into a new event after a stale response and deletion", async () => {
  store().startForm(EVENT);
  api.updateOrganizationEvent.mockRejectedValueOnce(refused(409, { error: "organization_event_stale" }));
  api.getOrganizationEvent.mockRejectedValueOnce(refused(404, { error: "organization_event_not_found" }));
  expect(await store().save()).toBeNull();
  expect(store().event).toBeNull();
  api.createOrganizationEvent.mockResolvedValueOnce(EVENT);
  expect(await store().save()).toBeNull();
  expect(api.createOrganizationEvent).not.toHaveBeenCalled();
});

it("removes only the unavailable order and respects earlier conflicts on the next save", async () => {
  store().startForm(null);
  store().setName("Workshop");
  for (const id of ["missing", "taken", "ok"]) store().togglePicked(id);
  api.createOrganizationEvent
    .mockRejectedValueOnce(refused(409, { error: "event_order_already_recorded", orderIds: ["taken"] }))
    .mockRejectedValueOnce(refused(404, { error: "event_order_not_found", orderId: "missing" }))
    .mockResolvedValueOnce(EVENT);
  expect(await store().save()).toBeNull();
  expect(await store().save()).toBeNull();
  store().togglePicked("taken");
  expect(store().picked).toEqual(["ok"]);
  expect(await store().save()).toBe(EVENT.id);
  expect(api.createOrganizationEvent).toHaveBeenLastCalledWith("Workshop", ["ok"]);
});

it("prevents adding a 201st order while still allowing a replacement", () => {
  store().startForm(null);
  for (let i = 0; i <= 200; i++) store().togglePicked(String(i));
  expect(store().picked).toHaveLength(200);
  store().togglePicked("0");
  store().togglePicked("200");
  expect(store().picked).toContain("200");
  expect(store().picked).toHaveLength(200);
});

it("recovers an edit when the latest version was temporarily unavailable", async () => {
  store().startForm(EVENT);
  api.updateOrganizationEvent.mockRejectedValue(refused(409, { error: "organization_event_stale" }));
  api.getOrganizationEvent.mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValueOnce({ ...EVENT, version: 3, name: "Updated" });
  expect(await store().save()).toBeNull();
  expect(store().saving).toBe(false);
  expect(store().saveError).toMatch(/Could not refresh/);
  expect(await store().save()).toBeNull();
  expect(store()).toMatchObject({ saving: false, name: "Updated", event: { version: 3 } });
  expect(api.createOrganizationEvent).not.toHaveBeenCalled();
});
