import { create } from "zustand";

import { listOrders, type Order } from "@/lib/api";
import { refusalCode, saveSignedInFile } from "@/lib/fileSave";
import { privateFileScope } from "@/lib/privateFileScope";
import { ownedReads } from "@/lib/ownedReads";
import { EVENT_ORDER_LIMIT, memberErrorMessage, refusal } from "@/lib/organizationMembers";
import * as events from "@/lib/organizationMembersApi";
import type { OrganizationEvent, OrganizationEventDetail } from "@/lib/organizationMembersApi";
import { EXPORT_NEEDS_REBUILD } from "@/lib/statementExport";
import { lostPartnerAccess, onOfficerAccessLost, useOrganizationMembers, type ReadStatus } from "@/store/organizationMembers";

/**
 * Liquidation records: the organization's own orders grouped by event, and the
 * statement pack for each (gridgo-client#474). GRIDGO adds every total up.
 */

export type PackFormat = "pdf" | "csv";
export type PackNotice = { id: string; tone: "success" | "error"; message: string };

type State = {
  list: OrganizationEvent[];
  status: ReadStatus;
  error: string | null;
  event: OrganizationEventDetail | null;
  eventStatus: ReadStatus;
  eventError: string | null;
  orders: Order[];
  ordersStatus: ReadStatus;
  ordersError: string | null;
  /** The form: what the event will be called and hold. */
  /** An unavailable edit must never fall through to creation on retry. */
  editingId: string | null;
  name: string;
  picked: string[];
  /** Orders another event already holds, learned when GRIDGO said so. */
  taken: string[];
  saving: boolean;
  saveError: string | null;
  deleting: boolean;
  deleteError: string | null;
  packing: string | null;
  packNotice: PackNotice | null;

  loadList: () => Promise<void>;
  open: (id: string, conflict?: "save" | "delete") => Promise<void>;
  loadOrders: () => Promise<void>;
  startForm: (event: OrganizationEventDetail | null) => void;
  setName: (name: string) => void;
  togglePicked: (orderId: string) => void;
  /** Resolves the event's id once it is stored. */
  save: () => Promise<string | null>;
  remove: () => Promise<boolean>;
  pack: (event: Pick<OrganizationEvent, "id" | "name">, format: PackFormat) => Promise<void>;
  reset: () => void;
};

const empty = () => ({
  list: [] as OrganizationEvent[],
  status: "idle" as ReadStatus,
  error: null,
  event: null,
  eventStatus: "idle" as ReadStatus,
  eventError: null,
  orders: [] as Order[],
  ordersStatus: "idle" as ReadStatus,
  ordersError: null,
  editingId: null,
  name: "",
  picked: [] as string[],
  taken: [] as string[],
  saving: false,
  saveError: null,
  deleting: false,
  deleteError: null,
  packing: null,
  packNotice: null,
});

const reads = ownedReads();
let packSequence = 0;

function rejectedOrders(error: unknown, picked: string[]): string[] {
  const body = (error as { body?: { orderId?: unknown; orderIds?: unknown } } | null)?.body;
  if (refusal(error) === "event_order_not_found") return picked.filter((id) => id === body?.orderId);
  const ids = body?.orderIds;
  if (refusal(error) !== "event_order_already_recorded" || !Array.isArray(ids)) return [];
  return picked.filter((id) => ids.includes(id));
}

/** "Founders Night" → "founders-night", for the file the officer keeps. */
export function packFileName(name: string, format: PackFormat): string {
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 48);
  return `${slug || "event"}-statement.${format}`;
}

export const useOrganizationEvents = create<State>((set, get) => ({
  ...empty(),

  loadList: async () => {
    set((state) => ({ status: state.status === "ready" ? "ready" : "loading", packNotice: null }));
    const result = await reads.run("list", events.listOrganizationEvents);
    if (!result || (!result.ok && lostPartnerAccess(result.error))) return;
    if (result.ok) set({ list: result.value, status: "ready", error: null });
    else set({ status: "failed", error: memberErrorMessage(result.error, "GRIDGO could not read your events. Check your connection and try again.") });
  },

  open: async (id, conflict) => {
    if (get().event?.id !== id || (!conflict && get().saving)) {
      reads.cancel("save");
      reads.cancel("delete");
      set({ saving: false, deleting: false });
    }
    if (!id) {
      reads.cancel("event");
      set({ event: null, eventStatus: "failed", eventError: "Open this event from your organization." });
      return;
    }
    set((state) => ({
      event: state.event?.id === id ? state.event : null,
      eventStatus: state.event?.id === id ? state.eventStatus : "loading",
      eventError: null,
      deleteError: conflict === "delete" ? state.deleteError : null,
      packNotice: null,
    }));
    const result = await reads.run("event", () => events.getOrganizationEvent(id));
    if (!result || (!result.ok && lostPartnerAccess(result.error))) return;
    if (result.ok && result.value.id === id) {
      const event = result.value;
      set({
        event, eventStatus: "ready",
        ...(conflict === "save" ? { saving: false, name: event.name, picked: event.orders.map((row) => row.orderId), taken: [] } : {}),
      });
    } else {
      const error = result.ok ? null : result.error;
      const unavailable = result.ok || refusal(error) === "organization_event_not_found";
      set({
        ...(unavailable ? { event: null } : {}),
        ...(conflict === "save" ? {
          saving: false,
          saveError: unavailable ? null : "Could not refresh this event. Check your connection and try again.",
        } : {}),
        eventStatus: "failed",
        eventError: memberErrorMessage(error, unavailable ? "This event is unavailable." : "Check your connection and try again."),
      });
    }
  },

  loadOrders: async () => {
    set((state) => ({ ordersStatus: state.ordersStatus === "ready" ? "ready" : "loading" }));
    const result = await reads.run("orders", listOrders);
    if (!result) return;
    if (result.ok) {
      set({
        orders: result.value.filter((order) => order.state !== "cancelled" && order.state !== "draft"),
        ordersStatus: "ready",
        ordersError: null,
      });
      return;
    }
    set({ ordersStatus: "failed", ordersError: memberErrorMessage(result.error, "GRIDGO could not read your orders. Check your connection and try again.") });
  },

  startForm: (event) => {
    reads.cancel("event");
    reads.cancel("save");
    reads.cancel("delete");
    set({
      event, saving: false, deleting: false, deleteError: null,
      editingId: event?.id ?? null,
      name: event?.name ?? "",
      picked: event?.orders.map((row) => row.orderId) ?? [],
      taken: [],
      saveError: null,
    });
  },

  setName: (name) => {
    if (!get().saving) set({ name, saveError: null });
  },

  togglePicked: (orderId) => {
    const { picked, saving, taken } = get();
    const remove = picked.includes(orderId);
    if (saving || (!remove && (taken.includes(orderId) || picked.length >= EVENT_ORDER_LIMIT))) return;
    set({ saveError: null, picked: remove ? picked.filter((id) => id !== orderId) : [...picked, orderId] });
  },

  save: async () => {
    const { event, editingId, name, picked, saving, deleting } = get();
    if (saving || deleting || !name.trim() || editingId !== (event?.id ?? null)) return null;
    set({ saving: true, saveError: null });
    const result = await reads.run("save", () =>
      event
        ? events.updateOrganizationEvent(event.id, { expectedVersion: event.version, name: name.trim(), orderIds: picked })
        : events.createOrganizationEvent(name.trim(), picked),
    );
    if (!result || (!result.ok && lostPartnerAccess(result.error))) return null;
    if (result.ok) {
      reads.cancel("event");
      set({ saving: false, editingId: result.value.id, event: result.value, eventStatus: "ready", eventError: null });
      void get().loadList();
      void useOrganizationMembers.getState().loadPartnership();
      return result.value.id;
    }
    const code = refusal(result.error);
    if (event && code === "organization_event_not_found") {
      reads.cancel("event");
      set({ saving: false, event: null, eventStatus: "failed", eventError: memberErrorMessage(result.error, "This event is unavailable.") });
      return null;
    }
    const stale = !!event && code === "organization_event_stale";
    const rejected = rejectedOrders(result.error, picked);
    set((state) => ({
      saving: stale,
      saveError: memberErrorMessage(result.error, "GRIDGO could not save the event. Check your connection and try again."),
      taken: [...new Set([...state.taken, ...rejected])],
      picked: state.picked.filter((id) => !rejected.includes(id)),
    }));
    if (event && stale) {
      await get().open(event.id, "save");
    }
    return null;
  },

  remove: async () => {
    const { event, deleting } = get();
    if (!event || deleting || get().saving) return false;
    set({ deleting: true, deleteError: null });
    const result = await reads.run("delete", () => events.deleteOrganizationEvent(event.id, event.version));
    if (!result || (!result.ok && lostPartnerAccess(result.error))) return false;
    if (result.ok || refusal(result.error) === "organization_event_not_found") {
      reads.cancel("event");
      set((state) => ({ deleting: false, event: null, eventStatus: "idle", list: state.list.filter((row) => row.id !== event.id) }));
      void get().loadList();
      void useOrganizationMembers.getState().loadPartnership();
      return true;
    }
    set({ deleting: false, deleteError: memberErrorMessage(result.error, "The event was not deleted. Check your connection and try again.") });
    if (refusal(result.error) === "organization_event_stale") {
      await get().open(event.id, "delete");
    }
    return false;
  },

  pack: async (event, format) => {
    if (get().packing) return;
    const sequence = ++packSequence;
    const isCurrent = privateFileScope(() => sequence === packSequence);
    set({ packing: `${event.id}:${format}`, packNotice: null });
    const notice = async (): Promise<PackNotice | null> => {
      try {
        const name = packFileName(event.name, format);
        const outcome = await saveSignedInFile(
          await events.eventPackRequest(event.id, format),
          name,
          format === "pdf" ? "application/pdf" : "text/csv",
          isCurrent,
        );
        if (outcome.kind === "cancelled") return null;
        if (outcome.kind === "saved") return outcome.message ? { id: event.id, tone: "success", message: outcome.message } : null;
        if (outcome.kind === "unavailable") return { id: event.id, tone: "error", message: EXPORT_NEEDS_REBUILD };
        return {
          id: event.id,
          tone: "error",
          message:
            refusalCode(outcome.body) === "organization_event_not_found"
              ? "This event was deleted."
              : "GRIDGO could not prepare that file. Try again in a moment.",
        };
      } catch {
        return { id: event.id, tone: "error", message: "GRIDGO could not prepare that file. Check your connection and try again." };
      }
    };
    const packNotice = await notice();
    if (isCurrent()) set({ packNotice, packing: null });
  },

  reset: () => {
    packSequence++;
    reads.cancel();
    set(empty());
  },
}));

onOfficerAccessLost(() => useOrganizationEvents.getState().reset());
