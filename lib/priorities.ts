/**
 * What the client wants GRIDGO to optimise for.
 *
 * Four things pull against each other on every print job: how good it comes
 * out, how fast it is ready, what it costs, and how far it has to travel. A
 * client cannot have all four first, so GRIDGO asks them to put the four in
 * order once and then matches on that order for the life of the account.
 *
 * It is an order, not a set of weights. Weights would need a number nobody can
 * give honestly ("quality 0.6"), and would make two shops tie in ways that are
 * impossible to explain. A strict order always produces one winner and always
 * produces a sentence: this shop won on speed, and speed is what you asked for
 * first. That sentence is the whole point — see `lib/shopMatch.ts`.
 *
 * The ranking belongs to the account: `store/priorities.ts` reads and writes
 * it through `GET|PUT /me/preferences`, and `POST /me/matches` matches on the
 * saved order. This module is the pure half — what a ranking is and how the
 * screen reads it back.
 */

export type Priority = "quality" | "speed" | "cost" | "distance";

/** Ordered best-first. Always every factor, never a partial list. */
export type PriorityRanking = readonly [Priority, Priority, Priority, Priority];

export const PRIORITIES: readonly Priority[] = ["quality", "speed", "cost", "distance"] as const;

export function priorityLabel(priority: Priority): string {
  switch (priority) {
    case "quality":
      return "Quality";
    case "speed":
      return "Speed";
    case "cost":
      return "Cost";
    case "distance":
      return "Distance";
  }
}

/** What ranking this first actually costs the client, said plainly. */
export function priorityBlurb(priority: Priority): string {
  switch (priority) {
    case "quality":
      return "The shop with the fullest board for what you are printing — more finishes, more sizes, sample photos of its own work.";
    case "speed":
      return "The shop that turns your job around soonest, even if it is across the city.";
    case "cost":
      return "The cheapest of the shops that can do it, priced on what is actually in your basket rather than a headline figure.";
    case "distance":
      return "The shop nearest your drop-off, so it travels the shortest way to you.";
  }
}

export function isPriority(value: unknown): value is Priority {
  return typeof value === "string" && (PRIORITIES as readonly string[]).includes(value);
}

/**
 * A ranking is complete only when it holds every factor, each exactly once. A
 * half-ranked list cannot match and must never be treated as one.
 */
export function isCompleteRanking(value: unknown): value is PriorityRanking {
  if (!Array.isArray(value) || value.length !== PRIORITIES.length) return false;
  const seen = new Set<string>();
  for (const entry of value) {
    if (!isPriority(entry) || seen.has(entry)) return false;
    seen.add(entry);
  }
  return true;
}

/** 1, 2 or 3. Null when this priority has not been placed yet. */
export function rankOf(order: readonly Priority[], priority: Priority): number | null {
  const index = order.indexOf(priority);
  return index === -1 ? null : index + 1;
}

/**
 * Tap-to-place, the way the ranking screen builds an order.
 *
 * Tapping an unplaced priority puts it next. Tapping a placed one takes it back
 * out along with everything ranked after it, because a client correcting second
 * place has not yet decided third — leaving third in place would silently
 * promote it.
 */
export function togglePlacement(
  order: readonly Priority[],
  priority: Priority,
): Priority[] {
  const index = order.indexOf(priority);
  if (index === -1) return [...order, priority];
  return order.slice(0, index);
}

/**
 * The order the cards are drawn in: ranked ones first, in rank order, then the
 * rest in their usual order.
 *
 * Cards drawn in a fixed order with a rank stamped on each read 1, 2, 4, 3 down
 * the screen, and a client checking their choice reads the column, not the
 * numerals (gridgo-client#127). Drawing in rank order makes the column the
 * answer: the numbers always count down the screen.
 */
export function displayOrder(order: readonly Priority[]): Priority[] {
  return [...order, ...PRIORITIES.filter((priority) => !order.includes(priority))];
}

/** Same factors in the same order. */
export function sameRanking(
  a: readonly Priority[] | null,
  b: readonly Priority[] | null,
): boolean {
  if (!a || !b || a.length !== b.length) return false;
  return a.every((priority, index) => priority === b[index]);
}

/** The order, as one sentence a client can check at a glance. */
export function rankingSentence(order: readonly Priority[]): string {
  if (order.length === 0) return "Nothing ranked yet.";
  const names = order.map((priority) => priorityLabel(priority).toLowerCase());
  if (order.length < PRIORITIES.length) {
    return `So far: ${names.join(", then ")}.`;
  }
  // Read back as the ordering it is, however many things are in it: a sentence
  // that hard-codes three stops being true the moment a fourth is added.
  const last = names[names.length - 1];
  return `GRIDGO matches on ${names.slice(0, -1).join(", then ")}, and last ${last}.`;
}

/**
 * A ranking saved before a factor existed, brought forward.
 *
 * Cost was added to the four after clients had already put three in order.
 * Their order is a real choice, so it is kept and the missing factor is
 * appended -- guessing that a client who never saw cost would have put it first
 * is putting words in their mouth, and sending them back to redo a screen they
 * already finished is worse.
 *
 * Anything that is not a valid prefix -- a repeat, a name that is not a factor
 * -- is not a partial answer and is discarded.
 */
export function completeRanking(stored: unknown): PriorityRanking | null {
  if (!Array.isArray(stored) || stored.length === 0) return null;
  const kept: Priority[] = [];
  for (const entry of stored) {
    if (!isPriority(entry) || kept.includes(entry)) return null;
    kept.push(entry);
  }
  for (const factor of PRIORITIES) {
    if (!kept.includes(factor)) kept.push(factor);
  }
  return isCompleteRanking(kept) ? kept : null;
}

/** Where the client is asked to rank, and where they go back to change it. */
export const PRIORITIES_ROUTE = "/priorities";

/** A single move preserves every other factor's relative position. */
export function movePriority(order: PriorityRanking, from: number, to: number): PriorityRanking {
  const next = [...order];
  const [factor] = next.splice(from, 1);
  next.splice(to, 0, factor);
  return isCompleteRanking(next) ? next : order;
}

/**
 * Swap once the leading edge crosses the next row's midpoint. Comparing
 * centres leaves the last rank unreachable when the drag is clamped to
 * the list, especially with different row heights at large text sizes.
 */
export function priorityDrag(
  rows: readonly ({ y: number; height: number } | undefined)[],
  from: number,
  dy: number,
) {
  const origin = rows[from];
  const first = rows[0];
  const last = rows[rows.length - 1];
  if (!origin || !first || !last || rows.some((row) => !row)) return { from, to: from, offset: 0 };

  const offset = Math.max(first.y - origin.y, Math.min(dy, last.y + last.height - origin.y - origin.height));
  const top = origin.y + offset;
  const bottom = top + origin.height;
  let to = from;
  rows.forEach((row, index) => {
    if (!row || index === from) return;
    const middle = row.y + row.height / 2;
    if (index < from && top <= middle) to--;
    if (index > from && bottom >= middle) to++;
  });
  return { from, to, offset };
}
