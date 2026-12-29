import { useEffect } from "react";
import { AppState } from "react-native";
import { subscribeLive } from "@/lib/live";
import { refreshDesignPreview, useDesignPreview } from "@/store/designPreview";

export function useDesignPreviewCheck() {
  const session = useDesignPreview(s => s.session);
  useEffect(() => {
    if (!useDesignPreview.getState().owner) return;
    void refreshDesignPreview();
    const listener = AppState.addEventListener("change", state => {
      if (state === "active") void refreshDesignPreview();
    });
    const unsubscribe = subscribeLive(resource => {
      if (resource === "identity" || resource === "settings") void refreshDesignPreview();
    });
    return () => { listener.remove(); unsubscribe(); };
  }, [session]);
}
