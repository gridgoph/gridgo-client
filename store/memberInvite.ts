import { create } from "zustand";

import { ownedReads } from "@/lib/ownedReads";
import { memberErrorMessage, refusal } from "@/lib/organizationMembers";
import * as members from "@/lib/organizationMembersApi";
import type { MemberInvite, MemberListEntries, MemberListEntry } from "@/lib/organizationMembersApi";
import { lostPartnerAccess, onOfficerAccessLost, type ReadStatus } from "@/store/organizationMembers";

/**
 * The term's join link, and the people on the member list who have not
 * answered yet (gridgo-client#474). Contacts stay in memory only.
 */

export type InviteNotice = { tone: "success" | "error" | "info"; message: string };

type State = {
  invite: MemberInvite | null;
  status: ReadStatus;
  error: string | null;
  replacing: boolean;
  notice: InviteNotice | null;

  entries: MemberListEntry[];
  entryCounts: MemberListEntries["counts"] | null;
  entriesNext: string | null;
  entriesStatus: ReadStatus;
  entriesError: string | null;
  loadingMore: boolean;
  removing: string | null;
  removeError: string | null;

  load: () => Promise<void>;
  replace: () => Promise<boolean>;
  setNotice: (notice: InviteNotice | null) => void;
  loadEntries: () => Promise<void>;
  moreEntries: () => Promise<void>;
  removeEntry: (entry: MemberListEntry) => Promise<boolean>;
  reset: () => void;
};

const empty = () => ({
  invite: null,
  status: "idle" as ReadStatus,
  error: null,
  replacing: false,
  notice: null,
  entries: [] as MemberListEntry[],
  entryCounts: null,
  entriesNext: null,
  entriesStatus: "idle" as ReadStatus,
  entriesError: null,
  loadingMore: false,
  removing: null,
  removeError: null,
});

const reads = ownedReads();
const INVITE_FAILED = "GRIDGO could not read your invite link. Check your connection and try again.";
const ENTRIES_FAILED = "GRIDGO could not read your member list. Check your connection and try again.";

function entriesFailure(error: unknown) {
  return {
    entriesStatus: "failed" as const,
    loadingMore: false,
    entriesError: memberErrorMessage(error, ENTRIES_FAILED),
  };
}

export const useMemberInvite = create<State>((set, get) => ({
  ...empty(),

  load: async () => {
    if (get().replacing) return;
    set((state) => ({ status: state.status === "ready" ? "ready" : "loading", error: null }));
    // A late "no link" from a previous session must never create a link as
    // the new officer. Check ownership between the read and the write.
    const existing = await reads.run("invite", members.getMemberInvite);
    if (!existing) return;
    const result = existing.ok && !existing.value
      ? await reads.run("invite", () => members.createMemberInvite())
      : existing;
    if (!result || (!result.ok && lostPartnerAccess(result.error))) return;
    if (result.ok) set({ invite: result.value, status: "ready", error: null });
    // An unread link is never handed out: it may have been replaced since.
    else set({ invite: null, status: "failed", error: memberErrorMessage(result.error, INVITE_FAILED) });
  },

  replace: async () => {
    if (get().replacing) return false;
    set({ replacing: true, notice: null });
    const result = await reads.run("invite", () => members.createMemberInvite(true));
    if (!result || (!result.ok && lostPartnerAccess(result.error))) return false;
    if (result.ok) {
      set({
        invite: result.value,
        status: "ready",
        error: null,
        replacing: false,
        notice: { tone: "success", message: "New link ready. The old link and QR no longer work." },
      });
      return true;
    }
    set({
      replacing: false,
      notice: { tone: "error", message: memberErrorMessage(result.error, "The link was not changed. Check your connection and try again.") },
    });
    return false;
  },

  setNotice: (notice) => set({ notice }),

  loadEntries: async () => {
    // Never let an old cursor supersede a new first page.
    set({ entriesStatus: "loading", loadingMore: false });
    const result = await reads.run("entries", () => members.getMemberListEntries());
    if (!result || (!result.ok && lostPartnerAccess(result.error))) return;
    if (result.ok) {
      set({
        entries: result.value.entries,
        entryCounts: result.value.counts,
        entriesNext: result.value.nextCursor,
        entriesStatus: "ready",
        entriesError: null,
        loadingMore: false,
      });
      return;
    }
    set(entriesFailure(result.error));
  },

  moreEntries: async () => {
    const { entriesNext, loadingMore } = get();
    if (!entriesNext || loadingMore || get().entriesStatus === "loading" || get().removing) return;
    set({ loadingMore: true });
    const result = await reads.run("entries", () => members.getMemberListEntries(entriesNext));
    if (!result || (!result.ok && lostPartnerAccess(result.error))) return;
    set((state) =>
      result.ok
        ? {
            entries: [...new Map([...state.entries, ...result.value.entries].map((row) => [row.id, row])).values()],
            entriesStatus: "ready" as const,
            entryCounts: result.value.counts,
            entriesNext: result.value.nextCursor,
            loadingMore: false,
            entriesError: null,
          }
        : entriesFailure(result.error),
    );
  },

  removeEntry: async (entry) => {
    if (get().removing || !get().entries.some((row) => row.id === entry.id)) return false;
    set({ removing: entry.id, removeError: null });
    const result = await reads.run("remove-entry", () => members.removeMemberListEntry(entry.id));
    if (!result || (!result.ok && lostPartnerAccess(result.error))) return false;
    const gone = result.ok || refusal(result.error) === "member_list_entry_not_found";
    if (gone) reads.cancel("entries");
    set((state) => ({
      removing: null,
      entries: gone ? state.entries.filter((row) => row.id !== entry.id) : state.entries,
      entryCounts: gone && state.entryCounts && state.entries.some((row) => row.id === entry.id)
        ? { ...state.entryCounts, waiting: Math.max(0, state.entryCounts.waiting - 1) }
        : state.entryCounts,
      removeError: result.ok ? null : memberErrorMessage(result.error, "That was not taken off. Check your connection and try again."),
    }));
    if (gone) void get().loadEntries();
    return result.ok;
  },

  reset: () => {
    reads.cancel();
    set(empty());
  },
}));

onOfficerAccessLost(() => useMemberInvite.getState().reset());
