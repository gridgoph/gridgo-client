import { create } from "zustand";

import * as api from "@/lib/api";
import type { OrganizationStatement, StatementPeriod } from "@/lib/api";
import { userFacingError } from "@/lib/copy";
import { customRangeProblem, organizationErrorMessage, type PeriodKind } from "@/lib/organization";
import { exportStatement, type ExportFormat } from "@/lib/statementExport";
import { useSession } from "@/store/session";

/**
 * The Organizations tab's statement (gridgo-client#160): the chosen period,
 * GRIDGO's totals for it, and the exports.
 *
 * Every figure is the API's. Nothing is added up on the phone — the statement
 * has to match the organization's closed orders exactly, and two sums of the
 * same orders that disagree by a centavo are worse than one.
 */

export type StatementStatus = "idle" | "loading" | "ready" | "failed";

type StatementSection = "overview" | "statements";

type StatementsState = {
  section: StatementSection;
  setSection: (section: StatementSection) => void;
  ownerId: string | null;
  kind: PeriodKind;
  customFrom: string;
  customTo: string;
  statement: OrganizationStatement | null;
  status: StatementStatus;
  error: string | null;
  exporting: ExportFormat | null;
  exportNotice: { tone: "success" | "error"; message: string } | null;
  setKind: (kind: PeriodKind) => void;
  setCustom: (range: { from: string; to: string }) => void;
  load: () => Promise<void>;
  exportAs: (format: ExportFormat) => Promise<void>;
  reset: () => void;
};

const EMPTY = {
  section: "overview" as StatementSection,
  ownerId: null,
  kind: "this_month" as PeriodKind,
  customFrom: "",
  customTo: "",
  statement: null,
  status: "idle" as StatementStatus,
  error: null,
  exporting: null,
  exportNotice: null,
};

let readSequence = 0;

/**
 * The statement, only when it was read for whoever is signed in now. A
 * spend statement is the organization's private record; another account on
 * the same phone never sees it, even for the moment before a re-read.
 */
export function useOwnStatement(): OrganizationStatement | null {
  const userId = useSession((s) => s.user?.id ?? null);
  return useStatements((s) => (userId && s.ownerId === userId ? s.statement : null));
}

// A different account, or nobody, signed in: drop the statement and its period.
useSession.subscribe((state, previous) => {
  if ((state.signingOut && !previous.signingOut) || state.user?.id !== previous.user?.id) {
    useStatements.getState().reset();
  }
});

/** The period to ask for, or null while a custom range is incomplete. */
export function requestedPeriod(
  state: Pick<StatementsState, "kind" | "customFrom" | "customTo">,
): StatementPeriod | null {
  if (state.kind !== "custom") return { kind: state.kind };
  if (customRangeProblem(state.customFrom, state.customTo)) return null;
  return { kind: "custom", from: state.customFrom, to: state.customTo };
}

function code(error: unknown): string | null {
  if (!(error instanceof api.ApiError)) return null;
  const body = error.body;
  return typeof body === "object" && body && "error" in body ? String((body as { error: unknown }).error) : null;
}

export const useStatements = create<StatementsState>((set, get) => ({
  ...EMPTY,

  setSection: (section) => set({ section }),

  setKind: (kind) => {
    readSequence++;
    set({ kind, statement: null, status: "idle", exporting: null, exportNotice: null });
    if (kind !== "custom" || requestedPeriod(get())) void get().load();
  },

  setCustom: ({ from, to }) => {
    if (customRangeProblem(from, to)) return;
    // The statement panel fetches once on focus. Don't export the previous range in between.
    readSequence++;
    set({
      section: "statements", kind: "custom", customFrom: from, customTo: to,
      status: "idle", statement: null, error: null, exporting: null, exportNotice: null,
    });
  },

  load: async () => {
    const ownerId = useSession.getState().user?.id ?? null;
    if (!ownerId || useSession.getState().signingOut) return;
    // Another account's statement is never shown; a first read keeps the period picked.
    const previous = get().ownerId;
    if (previous !== ownerId) set(previous ? { ...EMPTY, ownerId } : { ownerId });
    const period = requestedPeriod(get());
    if (!period) return;
    const sequence = ++readSequence;
    set({ status: "loading", error: null, exporting: null, exportNotice: null });
    try {
      const statement = await api.getOrganizationStatement(period);
      if (sequence !== readSequence || useSession.getState().user?.id !== ownerId) return;
      set({ statement, status: "ready", error: null });
    } catch (error) {
      if (sequence !== readSequence || useSession.getState().user?.id !== ownerId) return;
      set({
        status: "failed",
        statement: null,
        error:
          organizationErrorMessage(code(error)) ??
          userFacingError(error, "GRIDGO could not read this statement. Check your connection and try again."),
      });
    }
  },

  exportAs: async (format) => {
    const state = get();
    if (state.exporting || !state.statement || state.status !== "ready" || !state.ownerId) return;
    const sequence = readSequence;
    const active = () => sequence === readSequence && !useSession.getState().signingOut &&
      useSession.getState().user?.id === state.ownerId;
    if (!active()) return;
    set({ exporting: format, exportNotice: null });
    const result = await exportStatement(state.statement.period, format, active);
    if (!active()) return;
    set({
      exporting: null,
      exportNotice: result.ok
        ? result.message
          ? { tone: "success", message: result.message }
          : null
        : { tone: "error", message: result.message },
    });
  },

  reset: () => {
    readSequence++;
    set({ ...EMPTY });
  },
}));
