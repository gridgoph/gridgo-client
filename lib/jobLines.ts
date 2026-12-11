import { useReorderJob } from "@/store/reorderJob";

/**
 * The basket lines this print job has added, so cancelling the job can take
 * them back out.
 *
 * The listing sheet replaces itself with the artwork step once "Add to my
 * order" lands, so one Back from Artwork is the match screen again — and its
 * Cancel used to go Home as though nothing had been added, leaving the line in
 * the basket and the badge on Home. A job is one `useReorderJob` generation
 * (`beginPrintJob` moves it), so a line is held against the generation that
 * added it and a later job never inherits it. Lines added by an earlier job, or
 * anything else in the basket, are not this job's and stay where they are.
 *
 * In memory on purpose, like `lib/orderFlow.ts`: a reopened app has no job in
 * progress to cancel, and the basket it kept is still the client's.
 */

let held: { generation: number; lineIds: string[] } | null = null;

/** "Add to my order" put this line in the basket for the job on `generation`. */
export function recordJobLine(generation: number, lineId: string): void {
  if (held?.generation !== generation) held = { generation, lineIds: [] };
  if (!held.lineIds.includes(lineId)) held.lineIds.push(lineId);
}

/** The lines the current job added, oldest first. Empty once another job started. */
export function jobLinesNow(): string[] {
  if (!held || held.generation !== useReorderJob.getState().generation) return [];
  return [...held.lineIds];
}

/** The job was cancelled or its lines left the basket. */
export function forgetJobLines(): void {
  held = null;
}

/** The question Cancel asks once this job has put something in the basket. */
export function cancelJobCopy(names: readonly string[]): { question: string; body: string } {
  const what = names.length === 1 ? names[0] : `The ${names.length} items you added`;
  return {
    question: "Cancel this print?",
    body: `${what} ${names.length === 1 ? "comes" : "come"} out of your order. Anything else in your order stays.`,
  };
}
