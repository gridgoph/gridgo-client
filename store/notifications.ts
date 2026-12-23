import AsyncStorage from "@react-native-async-storage/async-storage";
import { create } from "zustand";

import type { Notification } from "@/lib/api";
import * as api from "@/lib/api";
import { appInstallChannel } from "@/lib/buildDistribution";
import { CONNECTION_ERROR_MESSAGE, isConnectionFailure } from "@/lib/connectionError";
import { groupInbox, isGroupUnread } from "@/lib/notificationPresentation";
import { freshUnread, nextBaseline, nudgeAnnouncement } from "@/lib/notificationNudge";
import { showsOnInstall } from "@/lib/releasePush";
import { useNotificationNudge } from "@/store/notificationNudge";

let generation = 0;
let readSequence = 0;
let appliedSequence = 0;
/** The newest read whose answer reached the store: an older answer never replaces it. */
let lastGoodRead = 0;
/**
 * The read on its way, for a caller that may share it. Two parts of the app
 * ask for the inbox as the app opens (Home, and the live stream starting);
 * the second takes the first one's answer when that read is this young.
 * A read asked for by a notification or a refresh hint never shares: its
 * answer must be newer than what it was told about.
 */
let pendingRead: { generation: number; sequence: number; startedAt: number; read: Promise<void> } | null = null;
const JOIN_READ_MS = 2_000;
/**
 * The longest a read asked for during this phone's own mark-read batch waits
 * for it. A PATCH may take up to the shared 20 s request deadline; a read
 * asked for now must not.
 */
export const HELD_READ_MAX_MS = 3_000;

/**
 * This phone's own mark-read batches for one account. Each PATCH raises an
 * invalidation, and reading the inbox for every one of them queued about 25
 * reads behind the PATCHes (dev end-to-end run, 6 Dec). Reads asked for while
 * a batch is out are held and become one read: after the last batch and its
 * rollback, or at `HELD_READ_MAX_MS`, whichever comes first. A read taken on
 * that deadline is mid-batch, so the batch's end still reads once. The hold
 * belongs to the account whose batches they are: a new owner, or sign-out,
 * drops it, and nothing from the old account reads or holds afterwards.
 */
type ReadHold = {
  generation: number;
  batches: number;
  /** A read was asked for and the batch's end still owes one. */
  pending: boolean;
  timer: ReturnType<typeof setTimeout> | null;
  /** Callers of a held read, answered when the read it became has finished. */
  waiters: (() => void)[];
  /** The read this hold started and has not finished: the next one waits for it. */
  reading: Promise<void> | null;
};
let hold: ReadHold | null = null;

function dropHold(): void {
  if (hold?.timer) clearTimeout(hold.timer);
  hold?.waiters.forEach((done) => done());
  hold = null;
}
const cacheKey = (ownerId: string) =>
  `gridgo-notifications:${encodeURIComponent(ownerId)}`;
function saveCache(state: NotificationsState): void {
  if (!state.ownerId) return;
  const { ownerId, items, readIds, snapshot, hiddenUnread } = state;
  void AsyncStorage.setItem(
    cacheKey(ownerId),
    JSON.stringify({ ownerId, items, readIds, snapshot, hiddenUnread }),
  ).catch(() => undefined);
}

type NotificationsState = {
  ownerId: string | null;
  setOwner: (id: string | null) => void;
  /** This install's rows: another install's release notices are left out. */
  items: Notification[];
  /**
   * Whether a row left out of `items` is still unread on GRIDGO. Mark all then
   * marks this install's rows one by one, because `read-all` would also mark
   * the notices the client's other phone has not read.
   */
  hiddenUnread: boolean;
  /**
   * Optimistic overlay until `PATCH /notifications/:id` (or read-all) lands.
   * Server `read` is the source of truth after refresh; this set only covers
   * swipes this phone has not yet seen come back on the list.
   */
  readIds: string[];
  /** Rollback feedback is local to the current account and never persisted. */
  readFailedIds: string[];
  /** Echoed to `PATCH /notifications/read-all`. Null until the first list. */
  snapshot: string | null;
  loading: boolean;
  error: string | null;
  /**
   * `joinPending`: take the answer of a read that started in the last moments
   * rather than asking again. `"any"` takes a read that is out however long
   * it has been: a pull to refresh must never send a second one beside it.
   */
  refresh: (options?: { joinPending?: boolean | "any" }) => Promise<void>;
  markRead: (id: string) => Promise<void>;
  /**
   * Mark every row of one job's card read. Each row is its own
   * `PATCH /notifications/:id`, so read state stays per row on the server;
   * a row whose patch fails comes back unread on its own.
   */
  markManyRead: (ids: readonly string[]) => Promise<void>;
  markAllRead: () => Promise<void>;
  /**
   * Row ids this phone has read from the server since the app last came to
   * the front, or null before that first read. A row outside it, unread,
   * swings the bell (`lib/notificationNudge.ts`). Never cached: a baseline
   * from an earlier launch would ring for everything that arrived while the
   * app was closed.
   */
  seenIds: string[] | null;
  /** The app left the front: the next read sets a new baseline and rings nothing. */
  rebaseline: () => void;
};

/** Server truth, plus whatever this phone has already dismissed. */
export function isNotificationRead(
  notification: Notification,
  readIds: readonly string[],
): boolean {
  return notification.read || readIds.includes(notification.id);
}

/** Unread cards, not rows: one job moving five times is one thing to read. */
export function countUnreadGroups(
  items: Notification[],
  readIds: readonly string[],
): number {
  return groupInbox(items).filter((group) =>
    isGroupUnread(group, (item) => isNotificationRead(item, readIds)),
  ).length;
}

/**
 * The rows this install shows. Release notices for another install channel
 * stay on GRIDGO, hidden rather than deleted, so the list, the badge and
 * Mark all count the same rows (`showsOnInstall`).
 */
function forThisInstall(items: Notification[]): Notification[] {
  const channel = appInstallChannel();
  return items.filter((item) => showsOnInstall(item, channel));
}

/** Drop overlay ids the server now agrees are read, or that left the window. */
function pruneReadIds(
  items: Notification[],
  readIds: readonly string[],
): string[] {
  return readIds.filter((id) =>
    items.some((item) => item.id === id && !item.read),
  );
}

export const useNotifications = create<NotificationsState>()((set, get) => ({
  ownerId: null,
  setOwner: (ownerId) => {
    if (get().ownerId === ownerId) return;
    dropHold();
    generation++;
    readSequence++;
    set({
      ownerId,
      items: [],
      hiddenUnread: false,
      readIds: [],
      readFailedIds: [],
      snapshot: null,
      loading: false,
      error: null,
      seenIds: null,
    });
    if (!ownerId) return;
    const currentGeneration = generation;
    const sequence = appliedSequence;
    void AsyncStorage.getItem(cacheKey(ownerId))
      .then((raw) => {
        if (
          !raw ||
          generation !== currentGeneration ||
          appliedSequence !== sequence
        )
          return;
        const cached = JSON.parse(raw) as Partial<NotificationsState>;
        if (cached.ownerId !== ownerId || !Array.isArray(cached.items)) return;
        set({
          items: forThisInstall(cached.items.filter((item) => item.userId === ownerId)),
          hiddenUnread: cached.hiddenUnread ?? false,
          readIds: cached.readIds ?? [],
          snapshot: cached.snapshot ?? null,
        });
      })
      .catch(() => undefined);
  },
  items: [],
  hiddenUnread: false,
  readIds: [],
  readFailedIds: [],
  snapshot: null,
  loading: false,
  error: null,
  seenIds: null,
  rebaseline: () => set({ seenIds: null }),
  refresh: ({ joinPending = false } = {}) => {
    const held = hold;
    if (!held || held.generation !== generation || held.batches === 0) {
      if (
        joinPending &&
        pendingRead &&
        pendingRead.generation === generation &&
        pendingRead.sequence === readSequence &&
        (joinPending === "any" || Date.now() - pendingRead.startedAt < JOIN_READ_MS)
      ) {
        return pendingRead.read;
      }
      return readInbox();
    }
    held.pending = true;
    held.timer ??= setTimeout(() => {
      if (hold !== held) return;
      held.timer = null;
      // Read now, and keep `pending`: the batch's end still owes a read.
      flushHeld(held, true);
    }, HELD_READ_MAX_MS);
    return new Promise<void>((done) => held.waiters.push(done));
  },
  markRead: async (id) => {
    const currentGeneration = generation;
    const { items, readIds } = get();
    const item = items.find((notification) => notification.id === id);
    if (item && isNotificationRead(item, readIds)) return;
    if (!readIds.includes(id)) set({ readIds: [...readIds, id] });
    try {
      await api.markNotificationRead(id, true);
      if (generation === currentGeneration) saveCache(get());
    } catch {
      if (generation !== currentGeneration) return;
      set({ readIds: get().readIds.filter((existing) => existing !== id) });
    }
  },
  markManyRead: async (ids) => {
    const currentGeneration = generation;
    const { items, readIds } = get();
    const unread = ids.filter((id) => {
      if (readIds.includes(id)) return false;
      const item = items.find((notification) => notification.id === id);
      return !item || !isNotificationRead(item, readIds);
    });
    if (!unread.length) return;
    set({ readIds: [...readIds, ...unread], readFailedIds: get().readFailedIds.filter((id) => !unread.includes(id)) });
    if (!hold || hold.generation !== currentGeneration) {
      dropHold();
      hold = { generation: currentGeneration, batches: 0, pending: false, timer: null, waiters: [], reading: null };
    }
    const held = hold;
    held.batches++;
    const results = await Promise.allSettled(
      unread.map((id) => api.markNotificationRead(id, true)),
    );
    held.batches--;
    // Another account's now: its hold was dropped with it, and nothing here reads.
    if (generation !== currentGeneration || hold !== held) return;
    const failed = new Set(
      unread.filter((_id, index) => results[index].status === "rejected"),
    );
    if (failed.size) {
      set({ readIds: get().readIds.filter((id) => !failed.has(id)), readFailedIds: [...get().readFailedIds, ...failed] });
    }
    saveCache(get());
    // The last batch and its rollback are in: the reads it held become one.
    if (held.batches === 0) {
      hold = null;
      if (held.pending) flushHeld(held, false);
    }
  },
  markAllRead: async () => {
    const currentGeneration = generation;
    const { items, readIds, snapshot, hiddenUnread } = get();
    const unread = items.filter((item) => !isNotificationRead(item, readIds));
    if (hiddenUnread) return get().markManyRead(unread.map((item) => item.id));
    if (!unread.length || !snapshot) return;
    const overlay = unread.map((item) => item.id);
    set({ readIds: [...readIds, ...overlay], readFailedIds: [] });
    try {
      await api.markAllNotificationsRead(snapshot);
      if (generation === currentGeneration) saveCache(get());
    } catch {
      if (generation !== currentGeneration) return;
      const drop = new Set(overlay);
      set({ readIds: get().readIds.filter((id) => !drop.has(id)), readFailedIds: overlay });
    }
  },
}));

function readInbox(): Promise<void> {
  const read = readInboxNow();
  const mine = { generation, sequence: readSequence, startedAt: Date.now(), read };
  pendingRead = mine;
  void read.finally(() => {
    if (pendingRead === mine) pendingRead = null;
  });
  return read;
}

async function readInboxNow(): Promise<void> {
  const { getState: get, setState: set } = useNotifications;
  const currentGeneration = generation;
  const sequence = ++readSequence;
  const hadItems = get().items.length > 0;
  set(hadItems ? { error: null } : { loading: true, error: null });
  try {
    const result = await api.listNotifications();
    // A good answer is kept until a newer read succeeds: a newer read that
    // fails never erases it, and an older one never replaces a newer one.
    if (generation !== currentGeneration || sequence <= lastGoodRead) return;
    lastGoodRead = sequence;
    appliedSequence++;
    const items = forThisInstall(result.notifications);
    const readIds = pruneReadIds(items, get().readIds);
    const { seenIds } = get();
    const fresh = freshUnread(seenIds, items, (item) =>
      isNotificationRead(item, readIds),
    );
    set({
      items,
      hiddenUnread: result.notifications.some(
        (item) => !item.read && !items.includes(item),
      ),
      snapshot: result.snapshot,
      loading: false,
      error: null,
      readIds,
      readFailedIds: pruneReadIds(items, get().readFailedIds),
      seenIds: nextBaseline(seenIds, items),
    });
    saveCache(get());
    // Once per read, however many arrived in it: one swing, one chime.
    if (fresh.length) useNotificationNudge.getState().nudge(nudgeAnnouncement(fresh));
  } catch (e) {
    if (generation !== currentGeneration || sequence !== readSequence) return;
    set({
      loading: false,
      // Fixed copy only: nothing a server or a platform wrote reaches the inbox.
      error: isConnectionFailure(e) ? CONNECTION_ERROR_MESSAGE : "Could not load notifications",
    });
  }
}

/** Turn a hold's waiting callers into one read; `stillOwed` keeps a read for the batch's end. */
function flushHeld(held: ReadHold, stillOwed: boolean): void {
  held.pending = stillOwed;
  if (held.timer) clearTimeout(held.timer);
  held.timer = null;
  const waiters = held.waiters.splice(0);
  // Never two inbox reads at once from a hold: the batch-end read waits for
  // the deadline read still out, then runs once.
  // A read queued behind it is sent only if its account is still the
  // current one: a switch or sign-out in between settles it unsent.
  const reading = held.reading
    ? held.reading.then(() => (held.generation === generation ? readInbox() : undefined))
    : readInbox();
  held.reading = reading;
  void reading.finally(() => {
    if (held.reading === reading) held.reading = null;
    waiters.forEach((done) => done());
  });
}

/** The inbox read behind pull to refresh: the list's own read, sharing one that is already out. */
export function refreshInboxOnPull(): Promise<void> {
  return useNotifications.getState().refresh({ joinPending: "any" });
}

/**
 * The tab badge, counted in cards so it matches the screen. A selector rather than stored state, so the count cannot
 * drift from the list and the dismissals it is derived from.
 */
export function useUnreadCount(): number {
  return useNotifications((state) => countUnreadGroups(state.items, state.readIds));
}
