import { useDesignPreview } from "@/store/designPreview";
import { takeShopInstall } from "@/lib/shopInstall";
import { linkIsHeld } from "@/store/heldLink";
import { useRouter } from "expo-router";
import { useEffect, type RefObject } from "react";

import { openFromNotification } from "@/lib/tabReturn";
import { usePendingPage } from "@/store/pendingPage";

/**
 * Opens the page a link was holding, once the tab shell is up. It goes on top
 * of Home, so Back leads there. `opened` tells the shell a link has had its say.
 */
export function useOpenPendingPage(userId: string | null, opened: RefObject<boolean>): void {
  const router = useRouter();
  const path = usePendingPage((s) => s.path);
  const { checking, enabled, session, failed, required, owner } = useDesignPreview();
  const scan = !!path && /^\/scan(?:[?#]|$)/.test(path);
  useEffect(() => {
    if (!userId || checking || failed || required || userId !== owner) return;
    void takeShopInstall().then(code => {
      const gate = useDesignPreview.getState();
      if (code && gate.enabled && gate.session === session && !opened.current && !linkIsHeld()) {
        usePendingPage.getState().hold("/scan?code=" + code);
      }
    });
  }, [userId, checking, session, opened, failed, required, owner]);
  useEffect(() => {
    if (scan && (checking || failed || required || owner !== userId)) return;
    if (!userId || !path) return;
    const frame = requestAnimationFrame(() => {
      if (usePendingPage.getState().path !== path) return;
      const page = usePendingPage.getState().take();
      if (!page || (scan && !useDesignPreview.getState().enabled)) return;
      opened.current = true;
      openFromNotification(router, page, null);
    });
    return () => cancelAnimationFrame(frame);
  }, [userId, path, router, opened, scan, checking, enabled, failed, required, owner]);
}
