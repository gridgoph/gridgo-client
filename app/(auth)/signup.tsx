import { useAuth, useClerk, useSignUp } from "@clerk/expo";
import { usePreventRemove } from "expo-router/react-navigation";
import { useEffect, useRef, useState } from "react";
import { Pressable, Text, type TextInput, View } from "react-native";

import { AuthDivider } from "@/components/auth/AuthDivider";
import { OTP_KEYBOARD_CLEARANCE, OtpCodeStep } from "@/components/auth/OtpCodeStep";
import { ProviderButtons } from "@/components/auth/ProviderButtons";
import { AuthLandingRedirect, useAuthLanding } from "@/components/AuthLandingRedirect";
import { PrintSticker } from "@/components/PrintSticker";
import { ErrorState } from "@/components/ErrorState";
import { FormScreen } from "@/components/FormScreen";
import { FormField } from "@/components/form/FormField";
import { InviteCodeField } from "@/components/InviteCodeField";
import { PasswordField } from "@/components/form/PasswordField";
import { TextField } from "@/components/form/TextField";
import { SignupConsentFields } from "@/components/legal/SignupConsentFields";
import { SecondaryButton } from "@/components/SecondaryButton";
import { PrimaryButton } from "@/components/PrimaryButton";
import { useFacebookOffered } from "@/hooks/useFacebookOffered";
import { shouldPreventAuthLeave, staysOnAuthScreen } from "@/lib/authLanding";
import { maskedSignupEmail, signupVerifyCopy } from "@/lib/verifyCode";
import {
  clerkDuplicateEmailError,
  clerkErrorMessage,
  clerkPasswordError,
  isAlreadySignedInError,
  passwordConfirmationError,
  splitFullName,
} from "@/lib/clerkAuth";
import { completeClerkAuth, withSettledClerkSession } from "@/lib/clerkComplete";
import {
  clearClerkSessionForNewAttempt,
  clerkSignOutRecoveryMessage,
  clerkSignOutRetryLabel,
  releaseClerkSession,
} from "@/lib/clerkSignIn";
import { continuationAfterSignUp, pendingSignupCode } from "@/lib/clerkSignUp";
import { enrollmentConsentBody, signupConsentProblem, signupDocuments } from "@/lib/legal";
import { useAuthFormOpen } from "@/lib/authFormOpen";
import { legalContext } from "@/lib/legalContext";
import { PASSWORD_RULE, newPasswordProblem } from "@/lib/signup";
import { useEnrollmentConsent } from "@/store/enrollmentConsent";
import { useLegalLibrary } from "@/store/legalLibrary";
import { useSession } from "@/store/session";
import { markSignupPending, signupInterrupted, useSignupFlow } from "@/store/signupFlow";
import { useSocialFinish } from "@/store/socialFinish";

export default function SignupScreen() {
  useAuthFormOpen();
  const { signUp, fetchStatus } = useSignUp();
  const { isLoaded, isSignedIn, getToken } = useAuth();
  const { setActive, signOut } = useClerk();
  const landing = useAuthLanding();
  const sessionError = useSession((state) => state.error);
  const adoptLoading = useSession((state) => state.loading);
  const facebook = useFacebookOffered();
  const providerBusy = useSocialFinish((state) => state.providerBusy);

  const [interrupted, setInterrupted] = useState<boolean | null>(null);
  const emailRef = useRef<TextInput>(null);
  const passwordRef = useRef<TextInput>(null);
  const confirmRef = useRef<TextInput>(null);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const libraryStatus = useLegalLibrary((state) => state.status);
  const documents = signupDocuments(useLegalLibrary((state) => state.documents));
  const {
    step,
    code,
    consent,
    passwordChecked,
    checkPassword,
    setConsent,
    enterEmailCode,
    setCode,
    reset: resetSignupFlow,
  } = useSignupFlow();
  const verifying = step === "emailCode";

  useEffect(() => {
    let active = true;
    void signupInterrupted().then((pending) => {
      if (active) setInterrupted(pending);
    });
    void useLegalLibrary.getState().load();
    useSocialFinish.getState().reset();
    return () => {
      active = false;
      useSignupFlow.getState().reset();
      // The boxes belonged to this form. A later Google sign-in on this phone
      // agrees for itself on Finish signing up.
      useEnrollmentConsent.getState().clear();
    };
  }, []);

  const startOver = () => {
    setInterrupted(false);
    markSignupPending(false);
    useEnrollmentConsent.getState().clear();
    resetSignupFlow();
    setError(null);
    void signUp?.reset();
  };

  // Verification stays on this screen; the platform back would otherwise
  // pop to welcome and lose the in-progress sign-up.
  // Disarm once landing is Home / complete-profile so adopt can leave.
  usePreventRemove(shouldPreventAuthLeave(landing, verifying), startOver);

  if (!staysOnAuthScreen(landing)) return <AuthLandingRedirect landing={landing} />;
  // Clerk can restore an attempt even after Start over. The phone's flag
  // decides whether this person still wants to continue it.
  if (interrupted === null || (interrupted && !isLoaded)) return null;

  const busy = fetchStatus === "fetching" || adoptLoading || providerBusy;
  // Versions to name, or an API with no legal library at all.
  const consentReady = Boolean(documents) || libraryStatus === "unsupported";
  const consentProblem = signupConsentProblem(consent);
  const recovery = interrupted && !isSignedIn && !verifying
    ? pendingSignupCode(signUp)
    : null;
  const savedEmail = maskedSignupEmail(signUp?.emailAddress);
  const verifyCopy = signupVerifyCopy(email || savedEmail);
  const signOutRetry = clerkSignOutRetryLabel(sessionError, error);

  const settleClerkForSignUp = async (alreadySignedIn: boolean) => {
    const existing = await clearClerkSessionForNewAttempt({
      isSignedIn: alreadySignedIn,
      signOut,
    });
    if (existing.status === "cleanup_failed") {
      useSession.getState().failClerkSync(existing.message);
      return "handled" as const;
    }
    return "ready" as const;
  };

  /**
   * Every Clerk sign-up outcome, in one place. Both the password step and the
   * emailed code end here so that `complete` always adopts the GRIDGO client —
   * finalizing alone leaves `user` null and the form on screen.
   */
  const continueSignUp = async (options?: { allowEmailCode?: boolean }) => {
    if (!signUp) return;
    const next = continuationAfterSignUp({
      status: signUp.status,
      unverifiedFields: signUp.unverifiedFields,
      missingFields: signUp.missingFields,
      existingSession: signUp.existingSession,
    });

    if (next.kind === "existing_session") {
      // Same trap as login: Clerk kept a leftover rather than creating this
      // account. Drop it so the details just typed can start a real sign-up.
      if (!(await releaseClerkSession(signOut))) {
        useSession.getState().failClerkSync(clerkSignOutRecoveryMessage);
        return;
      }
      throw new Error("You're currently logged in.");
    }
    if (next.kind === "complete") {
      markSignupPending(false);
      await completeClerkAuth({
        sessionId: signUp.createdSessionId,
        finalize: () => signUp.finalize(),
        getToken,
        signOut,
        setActive: (args) => setActive(args),
      });
      return;
    }
    if (next.kind === "email_code") {
      // Never straight after a verified code: that would mail a second one and
      // leave the person retyping into the same screen forever.
      if (options?.allowEmailCode === false) {
        throw new Error("Your email is verified, but the account still needs attention.");
      }
      const sent = await signUp.verifications.sendEmailCode();
      if (sent.error) throw sent.error;
      markSignupPending(true);
      enterEmailCode();
      return;
    }
    throw new Error(next.message);
  };

  const abandonClerkSession = async () => {
    if (await releaseClerkSession(signOut)) {
      useSession.getState().clearError();
      return;
    }
    useSession.getState().failClerkSync(clerkSignOutRecoveryMessage);
  };

  const reportSignUpFailure = (caught: unknown, fallback: string) => {
    if (isAlreadySignedInError(caught)) {
      // Clerk will not give up the session and will not let a new one start.
      // Offer sign-out instead of calling it a bad password.
      useSession.getState().failClerkSync(clerkSignOutRecoveryMessage);
      return;
    }
    setError(clerkErrorMessage(caught, fallback));
  };

  const holdAgreement = async () => {
    if (consentProblem || !consentReady) {
      setError(consentProblem ?? "GRIDGO's terms have not loaded yet. Try again in a moment.");
      return false;
    }
    // GRIDGO enrolls this account after Clerk's emailed code, from the shared
    // bridge. What was ticked here waits for it, naming the exact versions.
    useEnrollmentConsent.getState().hold(
      documents
        ? {
            kind: "versioned",
            body: enrollmentConsentBody(
              documents.map((doc) => doc.id),
              consent,
              await legalContext(),
            ),
          }
        : { kind: "legacy" },
    );

    return true;
  };

  const resumeSignup = async () => {
    if (!signUp || busy || pendingSignupCode(signUp) === "restart" || !(await holdAgreement())) return;
    setError(null);
    useSession.getState().finishSigningOut();
    useSession.getState().clearError();
    if (pendingSignupCode(signUp) === "resend") {
      try {
        const sent = await signUp.verifications.sendEmailCode();
        if (sent.error) throw sent.error;
      } catch (caught) {
        reportSignUpFailure(caught, "Could not send a new code. Try again.");
        return;
      }
    }
    setInterrupted(false);
    enterEmailCode();
  };

  const createAccount = async () => {
    if (!signUp || busy || !fullName.trim() || !email.trim() || !password) return;
    setPasswordError(null);
    setError(null);
    checkPassword();
    if (newPasswordProblem(password)) return;
    const mismatch = passwordConfirmationError(password, confirmPassword);
    if (mismatch) {
      setError(mismatch);
      return;
    }
    if (!(await holdAgreement())) return;
    setInterrupted(false);
    useSession.getState().finishSigningOut();
    useSession.getState().clearError();
    try {
      await withSettledClerkSession({
        isSignedIn: Boolean(isSignedIn),
        settle: settleClerkForSignUp,
        run: async () => {
          const result = await signUp.password({
            emailAddress: email.trim().toLowerCase(),
            password,
            ...splitFullName(fullName),
          });
          if (result.error) throw result.error;
          await continueSignUp();
        },
      });
    } catch (caught) {
      const duplicate = clerkDuplicateEmailError(caught);
      if (duplicate) {
        setError(duplicate);
        return;
      }
      const refusal = clerkPasswordError(caught);
      if (refusal) {
        setPasswordError(refusal);
        return;
      }
      reportSignUpFailure(
        caught,
        "Could not create your account. Check your details and try again.",
      );
    }
  };

  const resendEmailCode = async () => {
    if (!signUp) return;
    setError(null);
    try {
      const sent = await signUp.verifications.sendEmailCode();
      if (sent.error) throw sent.error;
    } catch (caught) {
      reportSignUpFailure(caught, "Could not send a new code. Try again.");
    }
  };

  const verifyEmail = async () => {
    // Read the store rather than the render's copy: a submit fired from the
    // keyboard can beat the re-render that carries the last keystroke.
    const typed = useSignupFlow.getState().code.trim();
    if (!signUp || typed.length < 6) return;
    setError(null);
    try {
      const result = await signUp.verifications.verifyEmailCode({ code: typed });
      if (result.error) throw result.error;
      await continueSignUp({ allowEmailCode: false });
      // Adopt succeeded: drop the code step so verifying cannot keep the
      // screen armed if landing is still resolving.
      resetSignupFlow();
    } catch (caught) {
      reportSignUpFailure(caught, "That code could not be verified.");
    }
  };

  const agreement = (
    <SignupConsentFields
      consent={consent}
      onChange={setConsent}
      documents={documents}
      status={libraryStatus}
      onRetry={() => void useLegalLibrary.getState().load({ force: true })}
      disabled={busy}
    />
  );

  return (
    <FormScreen
      edges={["bottom"]}
      contentContainerStyle={{ flexGrow: 1, justifyContent: "center" }}
      bottomOffset={verifying ? OTP_KEYBOARD_CLEARANCE : undefined}
    >
      <View className="gg-page gap-5 py-4" style={{ width: "100%", maxWidth: 480, alignSelf: "center" }}>
        {verifying ? (
          <>
            <OtpCodeStep
              heading={verifyCopy.heading}
              body={verifyCopy.body}
              code={code}
              onChangeCode={setCode}
              onSubmit={() => void verifyEmail()}
              onResend={() => void resendEmailCode()}
              busy={busy}
              submitLabel="Verify email"
              error={
                (error ?? sessionError) ? (
                  <ErrorState
                    label="Could not verify email"
                    body={(error ?? sessionError)!}
                    retryLabel={signOutRetry}
                    onRetry={signOutRetry ? () => void abandonClerkSession() : undefined}
                  />
                ) : null
              }
            />
            {!email ? <SecondaryButton label="Start over" disabled={busy} onPress={startOver} /> : null}
          </>
        ) : recovery === "continue" || recovery === "resend" ? (
          <>
            <View className="gap-2">
              <Text className="text-h2 text-text-primary" accessibilityRole="header">
                Continue signing up?
              </Text>
              <Text className="text-body text-text-secondary">
                {recovery === "resend"
                  ? `Your code expired. Review the terms to get a new code at ${savedEmail}.`
                  : `We sent a code to ${savedEmail}. Review the terms again to continue.`}
              </Text>
              <Pressable
                accessibilityRole="button"
                disabled={busy}
                onPress={startOver}
                className="gg-touch self-start justify-center"
              >
                <Text className="text-button text-text-primary">Start over</Text>
              </Pressable>
            </View>
            {agreement}
            {error ? <ErrorState label="Could not continue" body={error} /> : null}
            <PrimaryButton
              label={recovery === "resend" ? "Send a new code" : "Continue with code"}
              disabled={Boolean(consentProblem) || !consentReady || busy}
              onPress={() => void resumeSignup()}
            />
          </>
        ) : (
          <>
            <View className="gap-2">
              <View className="flex-row items-center gap-3">
                <PrintSticker name="email" size={38} />
                <Text className="flex-1 text-h2 text-text-primary" accessibilityRole="header">
                  Create Account
                </Text>
              </View>
              <Text className="text-body text-text-secondary">
                {recovery === "restart"
                  ? "Your sign-up expired. Enter your details again to get a new code."
                  : "We’ll email you a verification code."}
              </Text>
            </View>
            {/*
              One tap first, for the many who would rather not type a form.
              Drawn only once Clerk offers Facebook; until then sign-up is the
              email form it has always been, and Google and Apple stay on
              Sign in, where they create an account just the same.
            */}
            {facebook ? (
              <>
                <ProviderButtons facebook disabled={busy} onStart={() => setError(null)} />
                <AuthDivider label="or sign up with email" />
              </>
            ) : null}
            <View className="gap-3">
              <FormField label="Full name">
                <TextField
                  value={fullName}
                  onChangeText={setFullName}
                  placeholder="Ana Santos"
                  accessibilityLabel="Full name"
                  autoCapitalize="words"
                  textContentType="name"
                  returnKeyType="next"
                  onSubmitEditing={() => emailRef.current?.focus()}
                  maxLength={80}
                />
              </FormField>

              <FormField label="Email">
                <TextField
                  inputRef={emailRef}
                  value={email}
                  onChangeText={setEmail}
                  placeholder="you@email.com"
                  accessibilityLabel="Email"
                  autoCapitalize="none"
                  autoCorrect={false}
                  keyboardType="email-address"
                  textContentType="emailAddress"
                  returnKeyType="next"
                  onSubmitEditing={() => passwordRef.current?.focus()}
                  maxLength={120}
                />
              </FormField>

              <FormField
                label="Password"
                helper={PASSWORD_RULE}
                error={passwordError ?? (passwordChecked ? newPasswordProblem(password) : null)}
              >
                <PasswordField
                  inputRef={passwordRef}
                  value={password}
                  onChangeText={(value) => {
                    setPassword(value);
                    setPasswordError(null);
                    setError(null);
                  }}
                  accessibilityLabel="Password"
                  textContentType="newPassword"
                  returnKeyType="next"
                  onSubmitEditing={() => confirmRef.current?.focus()}
                />
              </FormField>

              <FormField label="Confirm password">
                <PasswordField
                  inputRef={confirmRef}
                  value={confirmPassword}
                  onChangeText={(value) => {
                    setConfirmPassword(value);
                    setPasswordError(null);
                    setError(null);
                  }}
                  accessibilityLabel="Confirm password"
                  textContentType="newPassword"
                  returnKeyType="go"
                  onSubmitEditing={() => void createAccount()}
                />
              </FormField>
              <InviteCodeField disabled={busy} />
            </View>

            {agreement}

            {/* Clerk's smart bot protection mounts its challenge here only when needed. */}
            <View nativeID="clerk-captcha" />

            {(error ?? sessionError) ? (
              <ErrorState
                label="Could not create account"
                body={(error ?? sessionError)!}
                retryLabel={signOutRetry}
                onRetry={signOutRetry ? () => void abandonClerkSession() : undefined}
              />
            ) : null}

            {consentProblem && fullName.trim() && email.trim() && password && confirmPassword ? (
              <Text className="text-caption text-text-secondary" accessibilityLiveRegion="polite">
                {consentProblem}
              </Text>
            ) : null}

            <PrimaryButton
              label={busy ? "Creating account…" : "Sign Up"}
              disabled={
                !fullName.trim() ||
                !email.trim() ||
                !password ||
                !confirmPassword ||
                Boolean(consentProblem) ||
                !consentReady ||
                busy
              }
              onPress={() => void createAccount()}
            />

            <Text className="text-center text-caption text-text-muted">
              Suppliers, riders, and Operations use their own GRIDGO app.
            </Text>
          </>
        )}
      </View>
    </FormScreen>
  );
}
