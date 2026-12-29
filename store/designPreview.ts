import { Platform } from "react-native";
import { create } from "zustand";

import { me, type User } from "@/lib/api";
import { installedClientBuild } from "@/lib/clientBuild";

type Access = { enabled: boolean; required: number | null };
const ordinary: Access = { enabled: false, required: null };

export function previewAccess(owner: string, user: User | null, build = installedClientBuild): Access {
  const preview = user?.designPreview;
  if (!owner || user?.id !== owner || user.role !== "client" ||
      (user.accountStatus ?? "active") !== "active" || preview?.enabled !== true) return ordinary;
  const limits = preview.minimumBuilds;
  if (![limits?.android, limits?.ios].every(n => Number.isSafeInteger(n) && n >= 0)) return ordinary;
  const minimum = build ? limits[build.os] : 0;
  return build && build.number < minimum ? { enabled: false, required: minimum } : { enabled: true, required: null };
}

// Separate from /me profile edits, which do not carry the authenticated projection.
export const useDesignPreview = create<Access & {
  owner: string | null;
  session: number;
  checking: boolean;
  failed: boolean;
}>(() => ({ ...ordinary, owner: null, session: 0, checking: false, failed: false }));

let sequence = 0;
export function setPreviewAccount(user: User | null) {
  sequence++;
  const owner = Platform.OS !== "web" && user?.role === "client" && (user.accountStatus ?? "active") === "active" ? user.id : null;
  useDesignPreview.setState({
    ...(owner ? previewAccess(owner, user) : ordinary),
    owner, session: sequence, checking: !!owner, failed: false,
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
    useDesignPreview.setState({ ...previewAccess(owner, user), checking: false });
  } catch {
    // No new grant from a failed read. A known required update needs a confirmed answer.
    if (read === sequence) useDesignPreview.setState({ enabled: false, required, failed: true, checking: false });
  }
}
