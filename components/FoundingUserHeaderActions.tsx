import { Platform } from "react-native";

import { HeaderNotificationBell } from "@/components/HeaderNotificationBell";
import { PushedHeaderActions } from "@/components/PushedHeaderActions";
import { foundingTesterView } from "@/lib/foundingTester";
import { useSession } from "@/store/session";

/**
 * The Founding User header's right side. Quest complete (screen G) is the
 * game's end screen and carries only the back control and title, as the
 * report draws it; every other state keeps the usual bell (and theme switch on
 * Android).
 *
 * Rendered as its own component, never swapped in as `headerRight`: the stack
 * calls `headerRight` inline, so trading one function for another when the
 * award lands would change the header's hook count and crash it.
 */
export function FoundingUserHeaderActions() {
  const earned = useSession((s) => foundingTesterView(s.user)?.kind === "earned");
  if (earned) return null;
  return Platform.OS === "android" ? <PushedHeaderActions /> : <HeaderNotificationBell />;
}

export const foundingUserHeaderRight = () => <FoundingUserHeaderActions />;
