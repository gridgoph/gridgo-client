import { create } from "zustand";

import * as api from "@/lib/api";
import type { PrivacyRequest, PrivacyRequestKind } from "@/lib/api";
import { PRIVACY_REQUEST_FAILED } from "@/lib/legal";

/**
 * The client's own privacy requests (`/me/privacy-requests`): the list on
 * Your data, and the send from the request screen.
 *
 * A store rather than screen state for the reason `store/loginFlow.ts` gives —
 * the send lands from an async continuation — and so the list is already up to
 * date when the client is taken back to it. Never persisted.
 */
type PrivacyRequestsState = {
  requests: PrivacyRequest[];
  status: "idle" | "loading" | "ready" | "failed";
  sending: boolean;
  error: string | null;
  /** The request just sent, for the confirmation. */
  sent: PrivacyRequest | null;
  load: () => Promise<void>;
  send: (kind: PrivacyRequestKind, details?: string) => Promise<PrivacyRequest | null>;
  clearSend: () => void;
  reset: () => void;
};

const initial = {
  requests: [] as PrivacyRequest[],
  status: "idle" as const,
  sending: false,
  error: null,
  sent: null,
};

// A reset invalidates old reads and writes, even when the same person signs back in.
// Leaving a form retires its confirmation, but must not unlock a second submission.
let account = 0;
let read = 0;
let form = 0;

export const usePrivacyRequests = create<PrivacyRequestsState>((set, get) => ({
  ...initial,

  load: async () => {
    const current = ++read;
    if (!get().requests.length) set({ status: "loading" });
    try {
      const requests = await api.listPrivacyRequests();
      if (current === read) set({ requests: sortNewestFirst(requests), status: "ready" });
    } catch {
      if (current === read) set({ status: "failed" });
    }
  },

  send: async (kind, details) => {
    if (get().sending) return null;
    const owner = account;
    const screen = form;
    set({ sending: true, error: null, sent: null });
    try {
      const request = await api.createPrivacyRequest(kind, details);
      if (owner !== account) return null;
      read++;
      set({
        status: "ready",
        sent: screen === form ? request : null,
        requests: sortNewestFirst([request, ...get().requests.filter((r) => r.id !== request.id)]),
      });
      return request;
    } catch {
      if (owner === account && screen === form) set({ error: PRIVACY_REQUEST_FAILED });
      return null;
    } finally {
      if (owner === account) set({ sending: false });
    }
  },

  clearSend: () => {
    form++;
    set({ error: null, sent: null });
  },
  reset: () => {
    account++;
    read++;
    set(initial);
  },
}));

function sortNewestFirst(requests: PrivacyRequest[]): PrivacyRequest[] {
  return [...requests].sort(
    (a, b) => (Date.parse(b.requestedAt) || 0) - (Date.parse(a.requestedAt) || 0),
  );
}
