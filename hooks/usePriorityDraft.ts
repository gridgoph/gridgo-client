import { useState } from "react";

import { displayOrder, isCompleteRanking, sameRanking, togglePlacement, type Priority, type PriorityRanking } from "@/lib/priorities";
import { usePriorities } from "@/store/priorities";
import { useSession } from "@/store/session";

/** Follow a delayed preference read until the first edit. A partial draft keeps
 * tap-to-place even if the account's original order arrives halfway through. */
export function usePriorityDraft() {
  const owner = useSession((state) => state.user?.id);
  const saved = usePriorities((state) => state.ranking);
  const clearError = usePriorities((state) => state.clearSaveError);
  const [draft, setDraft] = useState<{ owner?: string; order: readonly Priority[] } | null>(null);
  const order = draft && draft.owner === owner ? draft.order : saved ?? [];
  const complete = isCompleteRanking(order);

  function place(priority: Priority) {
    setDraft((previous) => ({
      owner,
      order: togglePlacement(previous && previous.owner === owner ? previous.order : saved ?? [], priority),
    }));
    clearError();
  }

  function reorder(next: PriorityRanking) {
    setDraft({ owner, order: next });
    clearError();
  }

  function restore() {
    setDraft(null);
    clearError();
  }

  return {
    order,
    rows: displayOrder(order),
    upToDate: sameRanking(order, saved),
    ranked: !!saved,
    placement: saved && complete ? undefined : { count: order.length, onPlace: place },
    reorder,
    restore,
  };
}
