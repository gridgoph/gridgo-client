import { useDesignPreview } from "@/store/designPreview";
import { takeShopInstall } from "@/lib/shopInstall";
import { openPublicSign } from "@/lib/openShopSign";
import { linkIsHeld } from "@/store/heldLink";
import { useRouter } from "expo-router";
import { useEffect, useRef, type RefObject } from "react";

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
  const install = useRef<{ page: string; session: number } | null>(null);
  useEffect(() => {
    if (install.current?.session !== session) install.current = null;
    if (!userId || checking || failed || required || userId !== owner) return;
    void takeShopInstall().then(code => {
      const gate = useDesignPreview.getState();
      // A foreground check can start or fail while the Play service replies.
      // Keep its result for this session until the next confirmed decision.
      if (code && gate.session === session && gate.owner === userId && !opened.current && !linkIsHeld()) {
        const page = "/scan?code=" + code;
        install.current = { page, session };
        usePendingPage.getState().hold(page);
      }
    });
  }, [userId, checking, session, opened, failed, required, owner]);
  useEffect(() => {
    if (scan && (checking || required || owner !== userId)) return;
    if (!userId || !path) return;
    const frame = requestAnimationFrame(() => {
      if (usePendingPage.getState().path !== path) return;
      const gate = useDesignPreview.getState();
      const fromInstall = install.current?.page === path && install.current.session === session;
      if (scan && (gate.session !== session || gate.checking || gate.required ||
          gate.owner !== userId || (gate.failed && fromInstall))) return;
      const page = usePendingPage.getState().take();
      if (!page) return;
      install.current = null;
      if (scan && !gate.enabled) {
        if (!fromInstall) void openPublicSign(page);
        return;
      }
      opened.current = true;
      openFromNotification(router, page, null);
    });
    return () => cancelAnimationFrame(frame);
  }, [userId, path, router, opened, scan, checking, enabled, failed, required, owner, session]);
}
