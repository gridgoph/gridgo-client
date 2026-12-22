import { ApiError } from "@/lib/api";
import { useMemberListDraft } from "@/store/memberListDraft";
import { useOrganizationEvents } from "@/store/organizationEvents";
import { useOrganizationMembers } from "@/store/organizationMembers";
import * as members from "@/lib/organizationMembersApi";
import { useMemberInvite } from "@/store/memberInvite";
import { useSession } from "@/store/session";
import { ORG_USER, TERM } from "@/test/organizationMembers";

jest.mock("@/lib/organizationMembersApi");

const api = jest.mocked(members);
const store = () => useMemberInvite.getState();
const INVITE: members.MemberInvite = {
  term: TERM,
  token: "tok",
  path: "/join/tok",
  createdAt: "2026-11-01T00:00:00Z",
  expiresAt: "2027-05-31T16:00:00Z",
};
const ENTRY: members.MemberListEntry = {
  id: "e1",
  name: "Alex Sample",
  contactKind: "email",
  contact: "alex@example.com",
  memberSince: "2024-08-01",
  expiresAt: "2026-12-26T00:00:00Z",
};
const COUNTS = { waiting: 1, accepted: 0, dismissed: 0, expired: 0, removed: 0 };

beforeEach(() => {
  Object.values(api).forEach((fn) => jest.isMockFunction(fn) && fn.mockReset());
  useSession.setState({ user: ORG_USER, source: "clerk", loading: false, error: null, signingOut: false });
  useOrganizationMembers.getState().reset();
  store().reset();
});

it("makes the term's link only when there is none", async () => {
  api.getMemberInvite.mockResolvedValueOnce(null);
  api.createMemberInvite.mockResolvedValueOnce(INVITE);
  await store().load();
  expect(store().invite).toEqual(INVITE);
  api.getMemberInvite.mockResolvedValueOnce(INVITE);
  await store().load();
  expect(api.createMemberInvite).toHaveBeenCalledTimes(1);
});

it("hands out no link it could not confirm", async () => {
  api.getMemberInvite.mockResolvedValueOnce(INVITE);
  await store().load();
  api.getMemberInvite.mockRejectedValueOnce(new Error("offline"));
  await store().load();
  expect(store()).toMatchObject({ invite: null, status: "failed" });
});

it("keeps the old link on screen when a new one was not made", async () => {
  api.getMemberInvite.mockResolvedValueOnce(INVITE);
  await store().load();
  api.createMemberInvite.mockRejectedValueOnce(new Error("offline"));
  expect(await store().replace()).toBe(false);
  expect(store().invite).toEqual(INVITE);
  expect(store().notice?.tone).toBe("error");
  api.createMemberInvite.mockResolvedValueOnce({ ...INVITE, path: "/join/new" });
  expect(await store().replace()).toBe(true);
  expect(api.createMemberInvite).toHaveBeenLastCalledWith(true);
  expect(store().invite?.path).toBe("/join/new");
});

it("takes a person off the list and reads the counts again", async () => {
  api.getMemberListEntries.mockResolvedValueOnce({ entries: [ENTRY], nextCursor: null, counts: COUNTS });
  await store().loadEntries();
  api.removeMemberListEntry.mockResolvedValueOnce(undefined);
  api.getMemberListEntries.mockResolvedValueOnce({ entries: [], nextCursor: null, counts: { ...COUNTS, waiting: 0 } });
  expect(await store().removeEntry(ENTRY)).toBe(true);
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(store().entries).toEqual([]);
  expect(store().entryCounts?.waiting).toBe(0);
});

it("never creates a link from a previous officer's late empty response", async () => {
  let finish!: (invite: null) => void;
  api.getMemberInvite.mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
  const pending = store().load();
  useSession.setState({ user: { ...ORG_USER, id: "other" } });
  finish(null);
  await pending;
  expect(api.createMemberInvite).not.toHaveBeenCalled();
  expect(store().invite).toBeNull();
});

it("does not cancel link rotation when focus asks for another read", async () => {
  let finish!: (invite: typeof INVITE) => void;
  api.createMemberInvite.mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
  api.getMemberInvite.mockResolvedValueOnce(INVITE);
  const rotating = store().replace();
  await store().load();
  finish({ ...INVITE, path: "/join/new" });
  expect(await rotating).toBe(true);
  expect(store().replacing).toBe(false);
  expect(store().invite?.path).toBe("/join/new");
});

it("does not remove a contact that has left this officer's list", async () => {
  api.removeMemberListEntry.mockResolvedValueOnce(undefined);
  api.getMemberListEntries.mockResolvedValueOnce({ entries: [], nextCursor: null, counts: COUNTS });
  expect(await store().removeEntry(ENTRY)).toBe(false);
  expect(api.removeMemberListEntry).not.toHaveBeenCalled();
});

it("drops the link, waiting contacts, pending pages, event details and unsent rows after access is withdrawn", async () => {
  api.getMemberInvite.mockResolvedValueOnce(INVITE);
  api.getMemberListEntries.mockResolvedValueOnce({ entries: [ENTRY], nextCursor: "later", counts: COUNTS });
  await store().load();
  await store().loadEntries();
  useMemberListDraft.getState().add(ENTRY);
  useOrganizationEvents.getState().setName("Private event");
  let finish!: (page: members.MemberListEntries) => void;
  api.getMemberListEntries.mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
  const more = store().moreEntries();
  api.removeMemberListEntry.mockRejectedValueOnce(new ApiError(403, { error: "officer_of_record_required" }));
  expect(await store().removeEntry(ENTRY)).toBe(false);
  finish({ entries: [ENTRY], nextCursor: "late", counts: COUNTS });
  await more;
  expect(useOrganizationMembers.getState().partner).toBe("none");
  expect(store()).toMatchObject({ invite: null, entries: [], entryCounts: null, entriesNext: null, loadingMore: false });
  expect(useMemberListDraft.getState().rows).toEqual([]);
  expect(useOrganizationEvents.getState().name).toBe("");
});

it("prevents a stale next page from cancelling a first-page refresh", async () => {
  api.getMemberListEntries.mockResolvedValueOnce({ entries: [ENTRY], nextCursor: "older", counts: COUNTS });
  await store().loadEntries();
  let finish!: (page: members.MemberListEntries) => void;
  api.getMemberListEntries.mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
  api.getMemberListEntries.mockResolvedValueOnce({ entries: [ENTRY], nextCursor: null, counts: COUNTS });
  const refresh = store().loadEntries();
  await store().moreEntries();
  finish({ entries: [], nextCursor: null, counts: { ...COUNTS, waiting: 0 } });
  await refresh;
  expect(api.getMemberListEntries).toHaveBeenCalledTimes(2);
  expect(store().entries).toEqual([]);
});
