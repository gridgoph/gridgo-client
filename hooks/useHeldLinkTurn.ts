import { useEffect, useState } from "react";

import { oneOrderOn } from "@/lib/oneOrder";
import { dropHeldLink } from "@/store/heldLink";
import { orderIsBack, useOrderResume } from "@/store/orderResume";
import { usePendingGroupInvite } from "@/store/pendingGroupInvite";
import { usePendingJoin } from "@/store/pendingJoin";
import { usePendingPage } from "@/store/pendingPage";
import { pickerRead } from "@/store/pickerResume";
import { usePlatformSettings } from "@/store/platformSettings";

/**
 * Whose launch may go on, and whose held link may open.
 *
 * When Android closes the app in the background it later starts it with the
 * link it was first opened with, as if that had been tapped again. Nothing
 * tells the two apart, so what the client was in the middle of goes first:
 * a file or receipt that came back from the picker (`pickerResume` drops the
 * link), or a saved order started after that same link opened the app.
 */
export function useHeldLinkTurn(userId: string | null): { resumeFor: string | null; openFor: string | null } {
  const [readFor, setReadFor] = useState<string | null>(null);
  useEffect(() => {
    if (!userId) return;
    let live = true;
    void pickerRead().then(() => { if (live) setReadFor(userId); });
    return () => { live = false; };
  }, [userId]);

  const hydrated = useOrderResume((s) => s.hydrated);
  const orderBack = useOrderResume((s) => orderIsBack(s, userId));
  const request = useOrderResume((s) => s.link !== null);
  const invite = usePendingGroupInvite((s) => s.token !== null);
  const join = usePendingJoin((s) => s.token !== null);
  const page = usePendingPage((s) => s.path !== null);
  const settings = usePlatformSettings((s) => s.settings);

  const resumeFor = userId && readFor === userId && hydrated ? userId : null;
  // The order opens only where GRIDGO says the flow is on. Until it has said, the link waits too.
  const yields = orderBack && (invite || join || request || page) && settings?.oneOrderFlow?.enabled !== false;
  const drop = resumeFor !== null && yields && oneOrderOn(settings);
  useEffect(() => {
    if (drop) dropHeldLink();
  }, [drop]);

  return { resumeFor, openFor: yields ? null : resumeFor };
}
