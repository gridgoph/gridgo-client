/**
 * An order's reference, as a person reads it out.
 *
 * The platform names an order `ord_3ff0128e105a`. That is a database key,
 * and it reached every screen as one: a lowercase run of twelve hex digits
 * with a prefix that means nothing to a client. This is the same identity
 * set for people — prefix dropped, upper case, grouped in fours so it can be
 * read over a counter or typed into a chat with Operations without losing a
 * digit — and nothing else: no new number is minted, so what the client
 * quotes is exactly what Operations searches by.
 */

const PREFIX = /^ord[_-]/i;

/** "3FF0-128E-105A" for `ord_3ff0128e105a`; null when there is no id. */
export function orderReference(id: string | null | undefined): string | null {
  const raw = (id ?? "").trim();
  if (!raw) return null;
  const bare = raw.replace(PREFIX, "").toUpperCase();
  if (!bare) return null;
  if (!/^[0-9A-F]{8,}$/.test(bare)) return bare;
  return bare.match(/.{1,4}/g)?.join("-") ?? bare;
}

/** The reference as a screen reader should say it: digit groups, not a word. */
export function orderReferenceSpoken(id: string | null | undefined): string | null {
  const reference = orderReference(id);
  return reference ? `Order reference ${reference.replace(/-/g, " ")}` : null;
}

/** "3FF0-128E-105A-77C1": the longest a grouped id runs in practice. */
const LONGEST_GROUPED = 19;

/**
 * True for a reference longer than any grouped one: a full UUID id, which is not plain hex
 * and so reaches the screen whole ("3F2C1A9E-1B2C-4D5E-8F90-123456789ABC"). It wraps in its
 * chip, so wherever the chip shares a line it needs a line of its own.
 */
export function isLongOrderReference(id: string | null | undefined): boolean {
  return (orderReference(id)?.length ?? 0) > LONGEST_GROUPED;
}

/**
 * True for a reference that may not fit its chip on one line: a full UUID, and the longest
 * grouped one. "3FF0-128E-105A-77C1" kept the one-line pill and read "3FF0-128E-105A-77…" at
 * text 2.0 (review of #690). It wraps at a hyphen instead; where it fits, it is one line as before.
 */
export function orderReferenceWraps(id: string | null | undefined): boolean {
  return (orderReference(id)?.length ?? 0) >= LONGEST_GROUPED;
}
