import { Platform } from "react-native";
import { useDesignPreview, ordinary, type Access } from "./designPreviewState";

import { me, type User } from "@/lib/api";
import { installedClientBuild } from "@/lib/clientBuild";

export { useDesignPreview } from "./designPreviewState";

export function previewAccess(owner: string, user: User | null, build = installedClientBuild): Access {
  const preview = user?.designPreview;
  if (!owner || user?.id !== owner || user.role !== "client" ||
      (user.accountStatus ?? "active") !== "active" || preview?.enabled !== true) return ordinary;
  const limits = preview.minimumBuilds;
  if (![limits?.android, limits?.ios].every(n => Number.isSafeInteger(n) && n >= 0)) return ordinary;
  const minimum = build ? limits[build.os] : 0;
  return build && build.number < minimum ? { enabled: false, required: minimum } : { enabled: true, required: null, ...(preview.inStore === true ? { inStore: true } : {}) };
}

let sequence = 0;
export function setPreviewAccount(user: User | null) {
  sequence++;
  const owner = Platform.OS !== "web" && user?.role === "client" && (user.accountStatus ?? "active") === "active" ? user.id : null;
  useDesignPreview.setState({
    inStore: false, ...(owner ? previewAccess(owner, user) : ordinary),
    quotes: false, paperBooking: false, owner, session: sequence, checking: !!owner, failed: false, retainProduct: false,
  });
}

export async function refreshDesignPreview() {
  const { owner, required } = useDesignPreview.getState();
  if (!owner) return;
  const read = ++sequence;
  useDesignPreview.setState({ checking: true, failed: false });
  try {
    const user = await me({ fresh: true });
    if (read !== sequence) return;
    const access = previewAccess(owner, user);
    useDesignPreview.setState({
      inStore: false, ...access, checking: false, retainProduct: false,
      quotes: access.enabled && user.designPreview?.quotes === true,
      paperBooking: access.enabled && user.accountType === "individual" && user.designPreview?.paperBooking === true,
    });
  } catch {
    // No new grant from a failed read. A known required update needs a confirmed answer.
    if (read === sequence) useDesignPreview.setState(state => ({
      enabled: false, inStore: false, quotes: false, paperBooking: false,
      required, failed: true, checking: false, retainProduct: state.enabled || state.retainProduct,
    }));
  }
}

/** Require the latest signed account read, including after a foreground refresh. */
export function paperEnabled(state: ReturnType<typeof useDesignPreview.getState>) {
  return !!state.owner && state.enabled && state.paperBooking && !state.checking && !state.failed;
}

export function quotesEnabled(state: ReturnType<typeof useDesignPreview.getState>) {
  return !!state.owner && state.enabled && state.quotes === true && !state.checking && !state.failed;
}
