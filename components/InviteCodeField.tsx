import { useEffect } from "react";

import { FormField } from "@/components/form/FormField";
import { TextField } from "@/components/form/TextField";
import { inviteFriendOn } from "@/lib/inviteFriend";
import { useInviteClaim } from "@/store/inviteClaim";
import { usePlatformSettings } from "@/store/platformSettings";

/**
 * Sign-up's optional Invite code (gridgo-api#596). Filled in when the code
 * came with the link (Android install referrer, iPhone copied link), and
 * editable. Sent once the account exists (`store/inviteClaim.ts`); nothing
 * about it can stop the account being made.
 *
 * Drawn only while GRIDGO runs Invite a friend: switched off, or on a GRIDGO
 * that does not know the switch, sign-up is exactly as before.
 */
export function InviteCodeField({ disabled }: { disabled?: boolean }) {
  const on = usePlatformSettings((state) => inviteFriendOn(state.settings));
  const code = useInviteClaim((state) => state.code);
  const source = useInviteClaim((state) => state.source);
  const setCode = useInviteClaim((state) => state.setCode);

  useEffect(() => {
    // A held "off" may be days old; ask again. A failed read keeps the field hidden.
    usePlatformSettings
      .getState()
      .load({ refresh: true })
      .then((settings) => {
        if (inviteFriendOn(settings)) void useInviteClaim.getState().checkHandover();
      })
      .catch(() => {});
  }, []);

  if (!on) return null;
  return (
    <FormField
      label="Invite code"
      optional
      helper={source === "link" && code ? "Filled in from your invite link." : "From the friend who shared GRIDGO with you. You can paste their link."}
    >
      <TextField
        value={code}
        onChangeText={setCode}
        placeholder="Invite code"
        accessibilityLabel="Invite code"
        autoCapitalize="characters"
        autoCorrect={false}
        returnKeyType="done"
        maxLength={64}
        editable={!disabled}
      />
    </FormField>
  );
}
