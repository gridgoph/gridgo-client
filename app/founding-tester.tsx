import { Stack } from "expo-router";

import { FoundingTesterScreen } from "@/components/FoundingTesterScreen";
import { foundingTesterView } from "@/lib/foundingTester";
import { pushedScreenOptions } from "@/lib/navigationHeaders";
import { useSession } from "@/store/session";

/** The usual pushed header's right side: the bell and theme switch. */
const { headerRight } = pushedScreenOptions("Founding User");

/**
 * Founding User (client#571), opened from Home's smart tile and the "+" sheet.
 * Quest complete (screen G) is the game's end screen and its header carries
 * only the back control and title, as the report draws it.
 */
export default function FoundingTesterRoute() {
  const earned = useSession((s) => foundingTesterView(s.user)?.kind === "earned");
  return (
    <>
      <Stack.Screen options={{ headerRight: earned ? () => null : headerRight }} />
      <FoundingTesterScreen />
    </>
  );
}
