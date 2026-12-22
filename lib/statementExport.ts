/**
 * Keeping an organization statement as a PDF or CSV (gridgo-client#160).
 *
 * The export is a signed-in GET, saved the way `lib/fileSave.ts` saves any
 * file GRIDGO hands only to a signed-in person.
 */

import * as api from "@/lib/api";
import { refusalCode, saveSignedInFile } from "@/lib/fileSave";
import { organizationErrorMessage } from "@/lib/organization";
import { privateFileScope } from "@/lib/privateFileScope";

export type ExportFormat = "pdf" | "csv";

export type ExportResult = { ok: true; message: string | null } | { ok: false; message: string };

export const EXPORT_NEEDS_REBUILD = "Saving a statement needs a rebuilt GRIDGO app on this phone.";

const MIME: Record<ExportFormat, string> = { pdf: "application/pdf", csv: "text/csv" };

export function statementFileName(
  period: { from: string; to: string },
  format: ExportFormat,
): string {
  return `organization-statement-${period.from}-${period.to}.${format}`;
}

function failure(status: number, body: string): ExportResult {
  return {
    ok: false,
    message:
      organizationErrorMessage(refusalCode(body)) ??
      (status === 401
        ? "GRIDGO could not confirm your sign-in just now. Try the export again in a moment."
        : "GRIDGO could not prepare that file. Try again in a moment."),
  };
}

export async function exportStatement(
  range: { from: string; to: string },
  format: ExportFormat,
  active: () => boolean,
): Promise<ExportResult> {
  const name = statementFileName(range, format);
  try {
    const isCurrent = privateFileScope(active);
    // Even when a preset crosses midnight, export the dates shown on the statement.
    const request = await api.statementExportRequest({ kind: "custom", from: range.from, to: range.to }, format);
    const outcome = await saveSignedInFile(request, name, MIME[format], isCurrent);
    if (!isCurrent() || outcome.kind === "cancelled") return { ok: true, message: null };
    if (outcome.kind === "unavailable") return { ok: false, message: EXPORT_NEEDS_REBUILD };
    if (outcome.kind === "refused") return failure(outcome.status, outcome.body);
    return { ok: true, message: outcome.message };
  } catch {
    return { ok: false, message: "GRIDGO could not prepare that file. Check your connection and try again." };
  }
}
