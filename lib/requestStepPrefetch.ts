import type { ClientAddress, DeadlineDays, PlatformSettings } from "@/lib/api";
import { liveGeneration } from "@/lib/live";

/** A product tap hands its read to the next screen once. Back, retry and
 * cutoff refreshes then ask the server normally. Never persist a job's data. */
function nextStep<T>() {
  let held: { key: string; owner: number; until: number; read: Promise<T> } | null = null;
  return {
    start(key: string, load: () => Promise<T>) {
      const read = load();
      held = { key, owner: liveGeneration(), until: Date.now() + 60_000, read };
      // A prefetch can fail before its screen opens. Let arrival retry it.
      void read.catch(() => {
        if (held?.read === read) held = null;
      });
    },
    take(key: string, load: () => Promise<T>) {
      const match = held;
      held = null;
      if (match && match.key === key && match.owner === liveGeneration() && Date.now() < match.until) {
        return match.read;
      }
      return load();
    },
    clear() { held = null; },
  };
}

export const nextDeadline = nextStep<DeadlineDays>();
export const nextAddresses = nextStep<ClientAddress[]>();
export const nextSettings = nextStep<PlatformSettings | null>();

export function clearRequestStepPrefetch(): void {
  nextDeadline.clear();
  nextAddresses.clear();
  nextSettings.clear();
}
