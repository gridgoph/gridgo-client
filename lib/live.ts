/** Silent refresh hints. Never contains domain data or grants access. */
export const LIVE_RESOURCES = [
  "orders",
  "calls",
  "jobs",
  "approvals",
  "escalations",
  "claims",
  "dispatch",
  "payouts",
  "notifications",
  "identity",
  "catalog",
  "services",
  "availability",
  "settings",
  "location",
  "credits",
  "carts",
] as const;
export type LiveResource = (typeof LIVE_RESOURCES)[number];
export type Invalidation = { resource: LiveResource; id?: string };
type Listener = (resource: LiveResource | "*") => void;
const listeners = new Set<Listener>();
let owner: string | null = null;
let generation = 0;
export const liveGeneration = () => generation;
export function setLiveOwner(next: string | null): void {
  if (owner === next) return;
  owner = next;
  generation += 1;
}
export function assertLiveGeneration(expected: number): void {
  if (expected !== generation)
    throw new Error("The account changed. Open this screen again.");
}
// When each resource was last hinted, as a count that only goes up. A screen
// that was not listening (it was covered) asks on its way back whether
// anything it shows was hinted while it was away.
let tick = 0;
const hintedAt = new Map<LiveResource | "*", number>();
export const liveTick = () => tick;
export function invalidate(resource: LiveResource | "*" = "*"): void {
  tick += 1;
  hintedAt.set(resource, tick);
  for (const listener of listeners) listener(resource);
}
/** Whether any of these resources, or everything, was hinted after `since` (a `liveTick()` taken earlier). */
export function invalidatedSince(resources: readonly LiveResource[], since: number): boolean {
  if ((hintedAt.get("*") ?? 0) > since) return true;
  return resources.some((resource) => (hintedAt.get(resource) ?? 0) > since);
}
// Requests this phone sent that change something at GRIDGO (anything but a
// read). A screen that skips a re-read because its data is seconds old must
// not skip it after the client has just done something.
let changes = 0;
export const changesSent = () => changes;
export function noteChangeSent(): void {
  changes += 1;
}
export function subscribeLive(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
export function readInvalidation(data: string): Invalidation | null {
  try {
    const value = JSON.parse(data) as Partial<Invalidation>;
    if (!value || !LIVE_RESOURCES.includes(value.resource as LiveResource))
      return null;
    if (value.id !== undefined && typeof value.id !== "string") return null;
    return {
      resource: value.resource as LiveResource,
      ...(value.id ? { id: value.id } : {}),
    };
  } catch {
    return null;
  }
}
