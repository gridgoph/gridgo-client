import { useEffect } from "react";

import { FormField } from "@/components/form/FormField";
import { TextField } from "@/components/form/TextField";
import { useInviteClaim } from "@/store/inviteClaim";

/**
 * Sign-up's optional Invite code (gridgo-api#596). Filled in when the code
 * came with the link (Android install referrer, iPhone copied code or link),
 * and editable. Sent once the account exists (`store/inviteClaim.ts`);
 * nothing about it can stop the account being made.
 *
 * Always drawn, and the hand-over always read: before the account exists
 * `GET /settings` answers 401, so the app cannot know whether GRIDGO runs
 * Invite a friend (QA 12 Dec 2026, B1). The claim lets GRIDGO decide — a
 * switched-off programme (`409 invite_friend_off`) or an older GRIDGO (404)
 * ends in silence, never an error.
 */
export function InviteCodeField({ disabled }: { disabled?: boolean }) {
  const code = useInviteClaim((state) => state.code);
  const source = useInviteClaim((state) => state.source);
  const setCode = useInviteClaim((state) => state.setCode);

  useEffect(() => {
    void useInviteClaim.getState().checkHandover();
  }, []);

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
