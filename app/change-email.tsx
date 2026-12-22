import { PrintSticker } from "@/components/PrintSticker";
import { useUser } from "@clerk/expo";
import { router } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Text, View } from "react-native";

import { ErrorState } from "@/components/ErrorState";
import { FormScreen } from "@/components/FormScreen";
import { LoadingOverlay } from "@/components/LoadingOverlay";
import { PrimaryButton } from "@/components/PrimaryButton";
import { SecondaryButton } from "@/components/SecondaryButton";
import { OTP_KEYBOARD_CLEARANCE, OtpCodeStep } from "@/components/auth/OtpCodeStep";
import { FormField } from "@/components/form/FormField";
import { TextField } from "@/components/form/TextField";
import {
  clientIdentity,
  confirmEmailChange,
  emailKeptByGridgo,
  EMAIL_ALREADY_REGISTERED,
  newEmailProblem,
  resendEmailCode,
  startEmailChange,
  type ClerkEmailAddress,
} from "@/lib/clerkIdentity";
import { useSession } from "@/store/session";

/**
 * Moving the address a client signs in with.
 *
 * Its own screen because it is a commitment with steps, not a field: an
 * address is claimed, a code is answered, and only then does anything change.
 * Doing it inline on **Your details** would also put a second yellow action on
 * a screen that already has one, and the yellow here has to be the step the
 * client is actually on.
 *
 * The ending this screen exists for is the one nobody expects. Clerk and
 * GRIDGO hold the address separately: Clerk can accept it while GRIDGO keeps
 * its own, because GRIDGO will not take an address another client's record
 * already holds. That is neither a failure to retry nor a success to
 * celebrate, so it is said in full and sent to Operations — the one thing this
 * screen must never do is quietly leave two different addresses on one account
 * and say "saved".
 */
export default function ChangeEmailScreen() {
  const { user: clerkUser, isLoaded } = useUser();
  const refresh = useSession((s) => s.refresh);
  const sessionUser = useSession((s) => s.user);

  // Clerk's primary address is the one that actually signs in, so it is what
  // this screen compares against — not GRIDGO's copy, which may lag it.
  const currentEmail = clientIdentity(clerkUser, sessionUser).email;

  const [address, setAddress] = useState("");
  const [pending, setPending] = useState<ClerkEmailAddress | null>(null);
  const [code, setCode] = useState("");
  const [action, setAction] = useState<"send" | "resend" | "confirm" | null>(null);
  const busy = action !== null;
  const [resent, setResent] = useState(false);
  const pendingAction = useRef(false);
  useEffect(() => () => { pendingAction.current = false; }, []);
  const [problem, setProblem] = useState<string | null>(null);
  /** Clerk moved and GRIDGO did not. A notice, deliberately not an error. */
  const [split, setSplit] = useState<string | null>(null);

  // The keyboard and button can both submit before React paints the overlay.
  // Back or an account switch invalidates any late response.
  async function perform(step: NonNullable<typeof action>, task: () => Promise<void>) {
    if (pendingAction.current) return;
    pendingAction.current = true;
    setAction(step);
    setProblem(null);
    setResent(false);
    try {
      await task();
    } finally {
      pendingAction.current = false;
      setAction(null);
    }
  }

  const current = () => pendingAction.current && useSession.getState().user?.id === sessionUser?.id;

  async function send() {
    if (!clerkUser || pendingAction.current) return;
    const wrong = newEmailProblem(address, currentEmail);
    if (wrong) {
      setProblem(wrong);
      return;
    }
    await perform("send", async () => {
      const outcome = await startEmailChange(clerkUser, address);
      if (!current()) return;
      if (outcome.status === "ok") {
        setPending(outcome.value);
        setCode("");
      } else {
        setProblem(outcome.status === "already_registered" ? EMAIL_ALREADY_REGISTERED : outcome.message);
      }
    });
  }

  async function resend() {
    if (!pending) return;
    await perform("resend", async () => {
      const outcome = await resendEmailCode(pending);
      if (!current()) return;
      if (outcome.status === "failed") setProblem(outcome.message);
      else {
        setCode("");
        setResent(true);
      }
    });
  }

  async function confirm() {
    if (!clerkUser || !pending) return;
    await perform("confirm", async () => {
      const outcome = await confirmEmailChange(clerkUser, pending, code);
      if (!current()) return;
      if (outcome.status !== "ok") {
        setProblem(outcome.status === "already_registered" ? EMAIL_ALREADY_REGISTERED : outcome.message);
        return;
      }
      // GRIDGO can keep a different email when the new one belongs to a
      // different account. Only close once the two copies agree.
      await refresh();
      if (!current()) return;
      const gridgoEmail = useSession.getState().user?.email ?? "";
      if (gridgoEmail.trim().toLowerCase() === outcome.value.trim().toLowerCase()) {
        router.back();
        return;
      }
      setSplit(emailKeptByGridgo(outcome.value, gridgoEmail || "the address it had"));
    });
  }

  if (isLoaded && !clerkUser) {
    return (
      <FormScreen overScrollMode="never">
        <View className="gg-page gap-6 pt-4">
          <ErrorState
            label="Sign-in unavailable"
            body="GRIDGO could not reach the account behind this client. Go back, then open your details again."
            retryLabel="Go back"
            onRetry={() => router.back()}
          />
        </View>
      </FormScreen>
    );
  }

  /*
   * The split ending takes the whole screen.
   *
   * A client who has just answered a code is expecting the screen to close, so
   * a sentence tucked under a form they have stopped reading is a sentence
   * they will not read. This replaces the form, because there is nothing left
   * to do here and the next move belongs to Operations.
   */
  if (split) {
    return (
      <FormScreen overScrollMode="never">
        <View className="gg-page gap-5 pb-10 pt-4">
          <View className="gap-3">
            <Text className="text-h2 text-text-primary" accessibilityRole="header">
              Your sign-in moved. GRIDGO’s copy did not.
            </Text>
            <Text className="text-body text-text-secondary">{split}</Text>
          </View>
          <SecondaryButton label="Back to your details" onPress={() => router.back()} />
        </View>
      </FormScreen>
    );
  }

  if (pending) {
    return (
      <FormScreen overScrollMode="never" bottomOffset={OTP_KEYBOARD_CLEARANCE} overlay={<LoadingOverlay visible={busy} label={action === "resend" ? "Sending a new code…" : "Checking that code…"} />}>
        <View className="gg-page gap-6 pb-16 pt-4">
          <OtpCodeStep
            heading="Check your new email"
            body={`We sent a six-digit code to ${pending.emailAddress}.`}
            code={code}
            onChangeCode={(next) => {
              setCode(next);
              setProblem(null);
              setResent(false);
            }}
            onSubmit={() => void confirm()}
            onResend={() => void resend()}
            busy={busy}
            submitLabel="Use this address"
            error={
              problem ? <ErrorState label="Couldn’t verify email" body={problem} /> :
                resent ? <Text accessibilityLiveRegion="polite" className="text-body text-text-primary">New code sent.</Text> : null
            }
          />
          <SecondaryButton
            label="Use a different address"
            disabled={busy}
            onPress={() => {
              setPending(null);
              setResent(false);
              setCode("");
              setProblem(null);
            }}
          />
        </View>
      </FormScreen>
    );
  }

  return (
    <FormScreen overScrollMode="never" overlay={<LoadingOverlay visible={busy} label="Sending your code…" />}>
      <View className="gg-page gap-5 pb-10 pt-4">
        <View className="gap-2">
          <View className="flex-row items-center gap-3">
            <PrintSticker name="email" size={38} />
            <Text className="min-w-0 flex-1 text-h3 text-text-primary" accessibilityRole="header">
              Sign-in email
            </Text>
          </View>
          {currentEmail ? <Text selectable className="text-body text-text-secondary">{currentEmail}</Text> : null}
        </View>

        <FormField
          label="New email"
          helper="Your email changes only after you confirm the six-digit code."
          error={problem}
        >
          <TextField
            value={address}
            invalid={!!problem}
            onChangeText={(next) => {
              setAddress(next);
              setProblem(null);
            }}
            placeholder="ana@company.com"
            accessibilityLabel="New email"
            keyboardType="email-address"
            textContentType="emailAddress"
            autoCapitalize="none"
            autoCorrect={false}
            editable={!busy}
            returnKeyType="go"
            onSubmitEditing={() => void send()}
          />
        </FormField>

        <PrimaryButton
          label={busy ? "Sending…" : "Send code"}
          disabled={busy || !clerkUser}
          onPress={() => void send()}
        />
      </View>
    </FormScreen>
  );
}
