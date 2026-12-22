import * as api from "@/lib/api";
import { useExpressGroup } from "@/store/expressGroup";
import { useGroupCheckout } from "@/store/groupCheckout";
import { useSession } from "@/store/session";
import { groupFixture } from "@/test/expressGroup";

jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  createExpressGroup: jest.fn(),
  getExpressGroup: jest.fn(),
  getExpressGroupTracking: jest.fn(),
  listMyExpressGroups: jest.fn(),
  listExpressShops: jest.fn(),
  prepareExpressGroup: jest.fn(),
}));

const group = useExpressGroup.getState;
const checkout = useGroupCheckout.getState;
const first = groupFixture({ state: "checkout_open" });
const other = groupFixture({ id: "grp_2", fulfillmentMode: "pickup", state: "checkout_open" });
const prepared = { group: first, cartId: "cart_1" } as api.ExpressGroupPrepared;

beforeEach(() => {
  jest.clearAllMocks();
  group().reset();
  checkout().reset();
});

it("does not erase the host's one-time invitation when an older list finishes", async () => {
  jest.mocked(api.listMyExpressGroups).mockResolvedValue([]);
  const previous = group().loadMine();
  // A more recent write is already visible.
  group().adopt(groupFixture());
  useExpressGroup.setState({ tokens: { grp_1: "once" } });
  await previous;
  expect(group().mine?.[0].id).toBe(first.id);
  expect(group().tokens[first.id]).toBe("once");
});

it("ignores stale membership failures and clears the gone state on rejoining", async () => {
  const refusal = new api.ApiError(403, { error: "group_membership_required" });
  jest.mocked(api.getExpressGroup).mockRejectedValue(refusal);
  const old = group().load(first.id);
  group().adopt(first);
  await old;
  expect(group().byId[first.id]).toBe(first);
  useExpressGroup.setState({ tracking: { [first.id]: { pickupCode: "local" } as api.ExpressGroupTracking } });
  await group().load(first.id);
  expect(group().tracking[first.id]).toBeUndefined();
  expect(group().gone[first.id]).toBeTruthy();
  group().adopt(first);
  expect(group().gone[first.id]).toBeUndefined();
});

it("cannot bring back an invite, tracking or a prepared price after an account swap", async () => {
  useSession.setState({ user: { id: "u_host" } as never });
  group().adopt(first);
  useExpressGroup.setState({ invite: { token: "old", status: "loading" }, tokens: { grp_1: "old" } });
  jest.mocked(api.createExpressGroup).mockResolvedValue({ group: first, inviteToken: "stale" });
  jest.mocked(api.getExpressGroupTracking).mockResolvedValue({ deliveryCode: "old" } as api.ExpressGroupTracking);
  jest.mocked(api.prepareExpressGroup).mockResolvedValue(prepared);
  const requests = [group().create({} as api.ExpressGroupSetup), group().loadTracking(first.id), checkout().start(first)];
  useSession.setState({ user: { id: "another" } as never });
  expect((await Promise.all(requests))[0]).toBeNull();
  expect(group()).toMatchObject({ invite: null, tokens: {}, tracking: {}, byId: {}, mine: null, error: null });
  expect(checkout()).toMatchObject({ prepared: null, groupId: null });
});

it("ignores a previous delivery quote when a pickup group is choosing its shop", async () => {
  jest.mocked(api.prepareExpressGroup).mockResolvedValue(prepared);
  jest.mocked(api.listExpressShops).mockResolvedValue([]);
  await Promise.all([checkout().start(first), checkout().start(other)]);
  expect(checkout()).toMatchObject({ groupId: other.id, prepared: null, preparing: false, shops: [] });
});

it("clears the previous price while repricing and drops shop errors for a different group", async () => {
  jest.mocked(api.listExpressShops).mockRejectedValue(new Error("offline"));
  jest.mocked(api.prepareExpressGroup).mockResolvedValue(prepared);
  await Promise.all([checkout().start(other), checkout().start(first)]);
  expect(checkout()).toMatchObject({ shopsError: null, prepared });
  const refresh = checkout().prepare();
  expect(checkout().prepared).toBeNull();
  await refresh;
  expect(checkout().prepared).toBe(prepared);
});

it("retires hidden memberships and ignores their late tracking response on a full list refresh", async () => {
  group().adopt(first);
  jest.mocked(api.listMyExpressGroups).mockResolvedValue([]);
  jest.mocked(api.getExpressGroupTracking).mockResolvedValue({ pickupCode: "old" } as api.ExpressGroupTracking);
  await Promise.all([group().loadMine(), group().loadTracking(first.id)]);
  expect(group().byId[first.id]).toBeUndefined();
  expect(group().tracking[first.id]).toBeUndefined();
  expect(group().gone[first.id]).toBeTruthy();
});
