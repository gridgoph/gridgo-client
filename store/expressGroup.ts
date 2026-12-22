import { create } from "zustand";
import { persist } from "zustand/middleware";

import * as api from "@/lib/api";
import { userFacingError } from "@/lib/copy";
import { groupErrorLine } from "@/lib/expressGroup";
import { createPersistStorage } from "@/lib/persistStorage";
import { apiErrorCode } from "@/lib/whoPrints";

/**
 * Whether this GRIDGO offers group orders. Unknown until `GET /me/express-groups`
 * answers; an API from before groups answers 404, and every group entry stays
 * hidden so today's Express flow is all there is.
 */
export type GroupsAvailable = "unknown" | "on" | "off";

export type GroupAction =
  | "create"
  | "join"
  | "files"
  | "leave"
  | "remove"
  | "close"
  | "cancel"
  | "paid_back"
  | "decision";

/** An invite link, read before joining. */
export type InviteRead =
  | { status: "loading"; token: string }
  | { status: "ready"; token: string; invite: api.ExpressGroupInvite }
  /** Already a member: the screen goes straight to the group. */
  | { status: "member"; token: string; groupId: string }
  | { status: "closed"; token: string; message: string }
  | { status: "error"; token: string; message: string };

type GroupState = {
  available: GroupsAvailable;
  /** The caller's own groups, newest answer from GRIDGO. */
  mine: api.ExpressGroup[] | null;
  byId: Record<string, api.ExpressGroup>;
  tracking: Record<string, api.ExpressGroupTracking>;
  /**
   * Invite tokens by group. GRIDGO returns a token once, at create, and keeps
   * only its digest, so the host's phone holds it to share again later. It
   * expires with the group.
   */
  tokens: Record<string, string>;
  /** Group ids whose last read failed, with what to say. */
  loadError: Record<string, string>;
  /** Groups this person is no longer in (left, removed, or gone), with what to say. */
  gone: Record<string, string>;
  busy: GroupAction | null;
  error: string | null;
  invite: InviteRead | null;

  readInvite: (token: string) => Promise<void>;
  loadMine: () => Promise<void>;
  load: (id: string) => Promise<api.ExpressGroup | null>;
  loadTracking: (id: string) => Promise<void>;
  create: (setup: api.ExpressGroupSetup) => Promise<api.ExpressGroup | null>;
  join: (token: string) => Promise<api.ExpressGroup | null>;
  saveFiles: (id: string, files: api.ExpressGroupFile[]) => Promise<boolean>;
  leave: (id: string) => Promise<boolean>;
  remove: (id: string, userId: string) => Promise<boolean>;
  close: (id: string) => Promise<boolean>;
  cancel: (id: string) => Promise<boolean>;
  setPaidBack: (id: string, userId: string, paidBack: boolean) => Promise<boolean>;
  decide: (id: string, decision: "use" | "cancel") => Promise<boolean>;
  adopt: (group: api.ExpressGroup) => void;
  clearError: () => void;
  reset: (keepTokens?: boolean) => void;
};

/** A route an API from before group orders does not have. */
function groupsMissing(error: unknown): boolean {
  return error instanceof api.ApiError && [404, 405].includes(error.status) && apiErrorCode(error) !== "group_not_found";
}

export function groupError(error: unknown, fallback: string): string {
  return groupErrorLine(apiErrorCode(error)) ?? userFacingError(error, fallback);
}

export const useExpressGroup = create<GroupState>()(
  persist(
    (set, get) => {
      let owner = 0;
      let listRead = 0;
      const reads = new Map<string, symbol>();
      const trackingReads = new Map<string, symbol>();
      // A list requested before a join, close or leave must not undo it.
      // A group's version alone cannot order all replies (e.g. checkout).
      const changed = (id: string) => {
        listRead++;
        reads.delete(id);
        trackingReads.delete(id);
      };
      const put = (group: api.ExpressGroup) => {
        const { id } = group;
        const state = get();
        if (state.byId[id]?.version > group.version) return;
        changed(id);
        const { [id]: _gone, ...gone } = state.gone;
        const { [id]: _error, ...loadError } = state.loadError;
        const { [id]: _token, ...otherTokens } = state.tokens;
        set({
          byId: { ...state.byId, [id]: group },
          mine: [group, ...(state.mine ?? []).filter((row) => row.id !== id)],
          tokens: group.state === "open" && group.me.userId === group.host.id ? state.tokens : otherTokens,
          available: "on",
          gone,
          loadError,
        });
      };
      const drop = (id: string) => {
        changed(id);
        const { [id]: _group, ...byId } = get().byId;
        const { [id]: _token, ...tokens } = get().tokens;
        const { [id]: _tracking, ...tracking } = get().tracking;
        const { [id]: _error, ...loadError } = get().loadError;
        set({ byId, tokens, tracking, loadError, mine: (get().mine ?? []).filter((row) => row.id !== id) });
      };

      /** Apply both success and failure only for the account that started the request. */
      const run = async <T, R>(action: GroupAction, fallback: string, work: () => Promise<T>, apply: (answer: T) => R): Promise<R | null> => {
        if (get().busy) return null;
        const session = owner;
        set({ busy: action, error: null });
        try {
          const answer = await work();
          return session === owner ? apply(answer) : null;
        } catch (error) {
          if (session === owner) set({ error: groupError(error, fallback) });
          return null;
        } finally {
          if (session === owner) set({ busy: null });
        }
      };
      const update = async (action: GroupAction, fallback: string, work: () => Promise<api.ExpressGroup>) =>
        (await run(action, fallback, work, (group) => {
          put(group);
          if (action === "decision") void get().loadTracking(group.id);
          return true;
        })) === true;

      return {
        available: "unknown",
        mine: null,
        byId: {},
        tracking: {},
        tokens: {},
        loadError: {},
        gone: {},
        busy: null,
        error: null,
        invite: null,

        adopt: put,

        readInvite: async (token) => {
          const reading = { status: "loading", token } as const;
          set({ invite: reading, error: null });
          try {
            const invite = await api.getExpressGroupInvite(token);
            if (get().invite !== reading) return;
            const known = get().mine;
            const mine = known?.some((row) => row.id === invite.id)
              ? known
              : await api.listMyExpressGroups().catch(() => [] as api.ExpressGroup[]);
            if (get().invite !== reading) return;
            set({
              invite: mine.some((group) => group.id === invite.id)
                ? { status: "member", token, groupId: invite.id }
                : { status: "ready", token, invite },
            });
          } catch (error) {
            if (get().invite !== reading) return;
            const code = apiErrorCode(error);
            const closed = code === "group_closed" || code === "group_full" || code === "group_not_found";
            set({
              invite: closed
                ? { status: "closed", token, message: groupErrorLine(code) as string }
                : { status: "error", token, message: groupError(error, "This invite did not load. Try again.") },
            });
          }
        },

        loadMine: async () => {
          const request = ++listRead;
          try {
            const groups = await api.listMyExpressGroups();
            if (request !== listRead) return;
            const byId = Object.fromEntries(groups.map((row) => [row.id, row]));
            const gone = { ...get().gone };
            const tracking = { ...get().tracking };
            for (const id of Object.keys(get().byId)) {
              if (byId[id]) continue;
              changed(id);
              delete tracking[id];
              gone[id] = groupErrorLine("group_membership_required") as string;
            }
            for (const group of groups) delete gone[group.id];
            // Tokens of groups that are no longer open are spent.
            const tokens = Object.fromEntries(
              Object.entries(get().tokens).filter(([id]) => groups.some((row) => row.id === id && row.state === "open" && row.host.id === row.me.userId)),
            );
            set({ available: "on", mine: groups, byId, tokens, tracking, gone });
          } catch (error) {
            if (request === listRead && groupsMissing(error)) set({ available: "off", mine: [] });
          }
        },

        load: async (id) => {
          const request = Symbol();
          reads.set(id, request);
          try {
            const group = await api.getExpressGroup(id);
            if (reads.get(id) !== request || group.id !== id) return null;
            put(group);
            return get().byId[id] ?? null;
          } catch (error) {
            if (reads.get(id) !== request) return null;
            const code = apiErrorCode(error);
            if (code === "group_membership_required" || code === "group_not_found") {
              drop(id);
              const line = code === "group_not_found" ? "This group is not open to you. Nothing of yours was ordered." : (groupErrorLine(code) as string);
              set({ gone: { ...get().gone, [id]: line } });
              return null;
            }
            set({ loadError: { ...get().loadError, [id]: groupError(error, "This group did not load. Try again.") } });
            return null;
          }
        },

        loadTracking: async (id) => {
          const request = Symbol();
          trackingReads.set(id, request);
          try {
            const tracking = await api.getExpressGroupTracking(id);
            if (trackingReads.get(id) === request) set({ tracking: { ...get().tracking, [id]: tracking } });
          } catch {
            // The group itself still says where things stand.
          }
        },

        create: (setup) =>
          run("create", "The group was not started. Try again.", () => api.createExpressGroup(setup), ({ group, inviteToken }) => {
            put(group);
            set({ tokens: { ...get().tokens, [group.id]: inviteToken } });
            return group;
          }),

        join: (token) =>
          run("join", "You did not join. Try again.", () => api.joinExpressGroup(token), (group) => {
            put(group);
            return group;
          }),

        saveFiles: (id, files) =>
          update("files", "Your files were not saved. Try again.", () => api.saveExpressGroupFiles(id, files)),

        leave: async (id) =>
          (await run("leave", "You are still in the group. Try again.", () => api.leaveExpressGroup(id), () => {
            drop(id);
            return true;
          })) === true,

        remove: (id, userId) =>
          update("remove", "They are still in the group. Try again.", () => api.removeExpressGroupMember(id, userId)),

        close: (id) =>
          update("close", "Checkout did not open. Try again.", () => api.closeExpressGroup(id)),

        cancel: (id) =>
          update("cancel", "The group was not cancelled. Try again.", () => api.cancelExpressGroup(id)),

        setPaidBack: (id, userId, paidBack) =>
          update("paid_back", "That tick did not save. Try again.", () => api.setExpressGroupPaidBack(id, userId, paidBack)),

        decide: (id, decision) =>
          update("decision", "Your choice did not save. Try again.", () => api.decideExpressGroupShop(id, decision)),

        clearError: () => set({ error: null }),

        reset: (keepTokens = false) => {
          owner++;
          listRead++;
          reads.clear();
          trackingReads.clear();
          set({
            available: "unknown", mine: null, byId: {}, tracking: {}, tokens: keepTokens ? get().tokens : {},
            loadError: {}, gone: {}, busy: null, error: null, invite: null,
          });
        },
      };
    },
    {
      name: "gridgo.client.expressGroupTokens.v1",
      storage: createPersistStorage(),
      // Only the invite tokens: everything else is GRIDGO's live answer.
      partialize: (state) => ({ tokens: state.tokens }) as unknown as GroupState,
    },
  ),
);
