import { create } from "zustand";

import * as api from "@/lib/api";
import type { ClientOrganization } from "@/lib/api";
import { userFacingError } from "@/lib/copy";
import { isApprovedOrganization, organizationErrorMessage } from "@/lib/organization";
import { useSession } from "@/store/session";

/**
 * The signed-in client's organization record: the officer of record, the
 * quarterly confirmation, and the case behind them (gridgo-client#164, #165).
 *
 * Read from `GET /me/organization`, never persisted — the officer is a fact
 * about responsibility, and a phone holding last month's answer is exactly the
 * outdated name #165 exists to catch. Tied to the account that read it, so a
 * different person signing in on the same phone never sees it.
 */

export type OrganizationStatus = "idle" | "loading" | "ready" | "failed";

type OrganizationState = {
  ownerId: string | null;
  organization: ClientOrganization | null;
  status: OrganizationStatus;
  error: string | null;
  confirming: boolean;
  confirmError: string | null;
  /** Set the moment a confirmation lands, so the screen can say so. */
  justConfirmed: boolean;
  load: () => Promise<void>;
  adopt: (organization: ClientOrganization | null) => void;
  confirm: () => Promise<boolean>;
  reset: () => void;
};

const EMPTY = {
  ownerId: null,
  organization: null,
  status: "idle" as OrganizationStatus,
  error: null,
  confirming: false,
  confirmError: null,
  justConfirmed: false,
};

let readSequence = 0;
let confirmationSequence = 0;

function code(error: unknown): string | null {
  if (!(error instanceof api.ApiError)) return null;
  const body = error.body;
  return typeof body === "object" && body && "error" in body ? String((body as { error: unknown }).error) : null;
}

export const useOrganization = create<OrganizationState>((set, get) => ({
  ...EMPTY,

  load: async () => {
    const ownerId = useSession.getState().user?.id ?? null;
    if (!ownerId || useSession.getState().signingOut) return;
    const sequence = ++readSequence;
    set((state) => ({
      // Another account's record is never shown while this one loads.
      ...(state.ownerId !== ownerId ? { ...EMPTY, ownerId } : {}),
      status: state.ownerId === ownerId && state.status === "ready" ? "ready" : "loading",
      error: null,
    }));
    try {
      const organization = await api.getOrganization();
      if (sequence !== readSequence || useSession.getState().user?.id !== ownerId) return;
      if (organization && organization.userId !== ownerId) {
        confirmationSequence++;
        set({ ...EMPTY, ownerId, status: "failed", error: "Check your account and try again." });
        return;
      }
      const previous = get().organization;
      const changed = organization?.currentOfficer?.id !== previous?.currentOfficer?.id ||
        organization?.approvalCase?.version !== previous?.approvalCase?.version;
      if (changed) confirmationSequence++;
      set({
        organization, status: "ready", error: null,
        ...(changed ? { confirming: false, confirmError: null, justConfirmed: false } : {}),
      });
    } catch (error) {
      if (sequence !== readSequence || useSession.getState().user?.id !== ownerId) return;
      // No organization record (a personal account), or an API from before
      // organizations: neither is a failure to show anyone.
      if (error instanceof api.ApiError && (error.status === 404 || error.status === 405)) {
        get().adopt(null);
        return;
      }
      if (error instanceof api.ApiError && (error.status === 401 || error.status === 403)) {
        confirmationSequence++;
        set({ ...EMPTY, ownerId, status: "failed", error: "Check your organization access and try again." });
        return;
      }
      set({
        status: get().organization ? "ready" : "failed",
        error: userFacingError(error, "GRIDGO could not read your organization. Pull down to try again."),
      });
    }
  },

  adopt: (organization) => {
    const { user, signingOut } = useSession.getState();
    if (signingOut || !user || (organization && organization.userId !== user.id)) return;
    readSequence++;
    confirmationSequence++;
    set({ ...EMPTY, organization, ownerId: user.id, status: "ready" });
  },

  confirm: async () => {
    const { organization, confirming, ownerId } = get();
    const { user, signingOut } = useSession.getState();
    const officerId = organization?.currentOfficer?.id;
    if (signingOut || !user || user.accountType !== "organization" || (user.accountStatus && user.accountStatus !== "active") ||
        ownerId !== user.id || confirming || !officerId ||
        !organization?.confirmationRequestedAt || !organization.actions.includes("confirm_officer") ||
        organization.approvalCase?.status === "pending" || organization.approvalCase?.status === "suspended") return false;
    const sequence = ++confirmationSequence;
    const active = () => sequence === confirmationSequence && useSession.getState().user?.id === ownerId;
    set({ confirming: true, confirmError: null, justConfirmed: false });
    try {
      const next = await api.confirmOrganizationOfficer(officerId);
      if (!active()) return false;
      if (next?.userId !== ownerId || next.currentOfficer?.id !== officerId || next.confirmationRequestedAt) {
        set({ confirming: false, confirmError: "Check the current officer and try again." });
        void get().load();
        return false;
      }
      readSequence++;
      set({ organization: next, status: "ready", error: null, confirming: false, justConfirmed: true });
      return true;
    } catch (error) {
      if (!active()) return false;
      set({
        confirming: false,
        confirmError:
          organizationErrorMessage(code(error)) ??
          userFacingError(error, "GRIDGO could not record that. Try again in a moment."),
      });
      // The officer moved under us: read what is true now.
      if (code(error) === "officer_changed" || code(error) === "officer_handover_pending") void get().load();
      return false;
    }
  },

  reset: () => {
    readSequence++;
    confirmationSequence++;
    set({ ...EMPTY });
  },
}));

/**
 * The organization record, only when it belongs to whoever is signed in now.
 * Every screen reads it through this, so a phone handed to another account
 * never shows the previous account's officer or case.
 */
export function useOwnOrganization(): ClientOrganization | null {
  const userId = useSession((s) => s.user?.id ?? null);
  return useOrganization((s) => (userId && s.ownerId === userId ? s.organization : null));
}

// A different account, or nobody, signed in: drop the record outright.
useSession.subscribe((state, previous) => {
  if ((state.signingOut && !previous.signingOut) || state.user?.id !== previous.user?.id) {
    useOrganization.getState().reset();
  }
});

/**
 * Whether the signed-in client is an approved organization — the gate for the
 * Organizations tab. The organization record only matters during an officer
 * handover, including when the replacement is declined and the original officer stays.
 */
export function useIsApprovedOrganization(): boolean {
  const user = useSession((s) => s.user);
  const organization = useOwnOrganization();
  return isApprovedOrganization(user, organization);
}
