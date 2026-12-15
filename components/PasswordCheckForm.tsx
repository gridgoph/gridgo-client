import { useSession } from "@clerk/expo";
import { usePreventRemove } from "expo-router/react-navigation";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Text, View } from "react-native";

import { OtpCodeStep } from "@/components/auth/OtpCodeStep";
import { ErrorState } from "@/components/ErrorState";
import { FormScreen } from "@/components/FormScreen";
import { TextField } from "@/components/form/TextField";
import { PrimaryButton } from "@/components/PrimaryButton";
import { SecondaryButton } from "@/components/SecondaryButton";
import { clerkErrorCode, clerkErrorMessage } from "@/lib/clerkAuth";
import { CONNECTION_ERROR_MESSAGE, isConnectionFailure } from "@/lib/connectionError";
import { attemptCheck, prepareCheck, sendCheckCode, type PasswordCheck } from "@/lib/passwordCheck";

const STOPPED = "Your password didn’t change.";
const FAILED = `${STOPPED} Sign in again and try once more.`;

function lostConnection(error: unknown) {
  return isConnectionFailure(error) || clerkErrorMessage(error, "") === CONNECTION_ERROR_MESSAGE;
}

type Props = {
  currentPassword: string;
  onVerified: () => void;
  onStop: (message: string) => void;
};

export function PasswordCheckForm({ currentPassword, onVerified, onStop }: Props) {
  const { isLoaded, session } = useSession();
  const [check, setCheck] = useState<PasswordCheck | null>(null);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const finished = useRef(false);
  const mounted = useRef(false);
  const started = useRef(false);
  const callbacks = useRef({ onStop, onVerified });

  useLayoutEffect(() => {
    callbacks.current = { onStop, onVerified };
  }, [onStop, onVerified]);

  useLayoutEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  const finish = useCallback((problem?: string) => {
    if (!mounted.current || finished.current) return;
    finished.current = true;
    if (problem) callbacks.current.onStop(problem);
    else callbacks.current.onVerified();
  }, []);

  usePreventRemove(true, () => finish(STOPPED));

  useEffect(() => {
    if (!isLoaded || started.current || finished.current) return;
    if (!session) {
      finish(FAILED);
      return;
    }
    // Clerk may refresh the session object while preparing the first factor.
    started.current = true;
    void session.startVerification({
      level: session.user.twoFactorEnabled ? "multi_factor" : "first_factor",
    }).then((step) => prepareCheck(session, step)).then(
      (next) => {
        if (!mounted.current || finished.current) return;
        if (next.kind === "complete") finish();
        else if (next.kind === "unsupported") finish(FAILED);
        else setCheck(next);
      },
      (error) => finish(lostConnection(error) ? `${STOPPED} ${CONNECTION_ERROR_MESSAGE}` : FAILED),
    );
  }, [isLoaded, session, finish]);

  async function submit(resend = false) {
    if (!session || !check || pending.current || finished.current) return;
    pending.current = true;
    setBusy(true);
    setError(null);
    try {
      if (resend) {
        await sendCheckCode(session, check);
        setCode("");
        return;
      }
      const next = await attemptCheck(session, check, check.kind === "password" ? currentPassword : code.trim());
      if (!mounted.current || finished.current) return;
      if (next.kind === "complete") {
        finish();
        return;
      }
      if (next.kind === "unsupported") {
        finish(FAILED);
        return;
      }
      setCheck(next);
      setCode("");
    } catch (e) {
      if (!mounted.current || finished.current) return;
      if (lostConnection(e)) setError(CONNECTION_ERROR_MESSAGE);
      else if (check.kind === "password") finish(`${STOPPED} Check your current password and try again.`);
      else if (resend) setError("Couldn’t send a code. Try again.");
      else if (clerkErrorCode(e) === "verification_expired") setError("That code expired. Use a new one.");
      else setError("Couldn’t verify that code. Check it and try again.");
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  const problem = error ? (
    <ErrorState label={error === CONNECTION_ERROR_MESSAGE ? "Connection lost" : "Check the code"} body={error} />
  ) : null;

  return (
    <FormScreen>
      <View className="gg-page gap-4 pb-16 pt-4">
        {check?.kind === "email_code" || check?.kind === "phone_code" || check?.kind === "totp" ? (
          <OtpCodeStep
            heading={check.kind === "email_code" ? "Check your email" : "Check your phone"}
            body={check.kind === "totp"
              ? "Enter the code from your authenticator app."
              : `Enter the code sent to ${check.destination}.`}
            code={code}
            onChangeCode={setCode}
            onSubmit={() => void submit()}
            onResend={check.kind === "totp" ? undefined : () => void submit(true)}
            submitLabel="Verify and continue"
            error={problem}
            busy={busy}
          />
        ) : check ? (
          <>
            <Text className="text-h2 text-text-primary" accessibilityRole="header">Confirm it’s you</Text>
            {check.kind === "password" ? (
              <Text className="text-body text-text-secondary">Use the current password you just entered.</Text>
            ) : (
              <TextField
                value={code}
                onChangeText={setCode}
                placeholder="Backup code"
                accessibilityLabel="Backup code"
                autoCapitalize="none"
                autoCorrect={false}
                editable={!busy}
              />
            )}
            {problem}
            <PrimaryButton
              label={busy ? "Checking…" : "Verify and continue"}
              disabled={busy || (check.kind !== "password" && !code.trim())}
              onPress={() => void submit()}
            />
          </>
        ) : <Text className="text-body text-text-primary">Starting your check…</Text>}
        <SecondaryButton label="Cancel" onPress={() => finish(STOPPED)} />
      </View>
    </FormScreen>
  );
}
