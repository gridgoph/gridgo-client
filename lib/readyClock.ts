/** "2:41 PM" in Davao time. */
export function clockOf(at: string | null | undefined): string | null {
  if (!at) return null;
  const date = new Date(at);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleTimeString("en-US", { timeZone: "Asia/Manila", hour: "numeric", minute: "2-digit" });
}

/** "3:30 PM" today, "Tue, Dec 29, 3:30 PM" on another day (Davao). */
export function readyByLabel(at: string | null | undefined, now: number): string | null {
  const time = clockOf(at);
  if (!time || !at) return null;
  const zone = { timeZone: "Asia/Manila" } as const;
  const day = new Date(at).toLocaleDateString("en-CA", zone);
  if (day === new Date(now).toLocaleDateString("en-CA", zone)) return time;
  return `${new Date(at).toLocaleDateString("en-US", { ...zone, weekday: "short", month: "short", day: "numeric" })}, ${time}`;
}
