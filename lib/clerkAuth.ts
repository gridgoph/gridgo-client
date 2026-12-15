import { safeErrorText } from "@/lib/connectionError";

export type GridgoRole = "client" | "supplier" | "rider" | "ops_admin" | "super_admin";

type ClerkFieldError = {
  code?: string;
  meta?: { paramName?: string };
  longMessage?: string;
  message?: string;
};

type ClerkErrorShape = { errors?: ClerkFieldError[] };

/** Split a display name into the fields Clerk's password sign-up accepts. */
export function splitFullName(fullName: string): {
  firstName: string;
  lastName?: string;
} {
  const [firstName = "", ...rest] = fullName.trim().split(/\s+/);
  const lastName = rest.join(" ");
  return { firstName, ...(lastName ? { lastName } : {}) };
}

export function passwordConfirmationError(
  password: string,
  confirmation: string,
): string | null {
  return password === confirmation ? null : "Passwords do not match.";
}

/**
 * Clerk errors are structured; keep the most specific safe copy available.
 *
 * A request Clerk could not send is not structured: its message is
 * `Network error at "<Clerk URL and query>"`, so everything goes through the
 * same filter as the API's errors.
 */
export function clerkErrorMessage(error: unknown, fallback: string): string {
  const clerkError = error as ClerkErrorShape | null;
  const first = clerkError?.errors?.[0];
  const text =
    first?.longMessage || first?.message || (error instanceof Error ? error.message : "");
  return text ? safeErrorText(text, fallback) : fallback;
}

/** A taken address blocks sign-up even when Clerk also rejects the password. */
export function clerkDuplicateEmailError(error: unknown): string | null {
  const errors = (error as ClerkErrorShape | null)?.errors;
  if (!Array.isArray(errors)) return null;
  const duplicate = errors.find((item) => item?.code === "form_identifier_exists");
  if (!duplicate) return null;
  return clerkErrorMessage(
    { errors: [duplicate] },
    "That email address is already registered. Sign in instead.",
  );
}

export function isCurrentPasswordError(item: ClerkFieldError): boolean {
  return (
    item?.code === "form_password_incorrect" ||
    item?.code === "form_password_validation_failed" ||
    item?.meta?.paramName === "current_password"
  );
}

// Some Clerk responses have only a sentence. A reset or rate-limit error can
// mention "password" too, so look for a specific policy refusal.
const PASSWORD_POLICY_TEXT =
  /not strong enough|found in a breach|data breach|pwned|password complexity|password.*(?:leaked|compromised|characters|uppercase|capital letter|symbol|too short|too long|too weak)/i;

/** Find the new-password refusal even if Clerk reported another field first. */
export function clerkPasswordError(error: unknown): string | null {
  const errors = (error as ClerkErrorShape | null)?.errors;
  if (Array.isArray(errors)) {
    for (const item of errors) {
      if (isCurrentPasswordError(item)) continue;
      const param = item?.meta?.paramName;
      const message = clerkErrorMessage({ errors: [item] }, "");
      if (
        param === "new_password" ||
        param === "password" ||
        item?.code?.startsWith("form_password_") ||
        PASSWORD_POLICY_TEXT.test(message)
      ) {
        return message || "Choose a different password.";
      }
    }
    return null;
  }
  const message = clerkErrorMessage(error, "");
  return PASSWORD_POLICY_TEXT.test(message) ? message : null;
}

/**
 * Clerk's own name for what it refused, or null.
 *
 * The code is the half that survives translation and rewording, so anything
 * deciding what to *do* about a refusal reads this; the sentence is only for
 * showing. `clerkErrorMessage` is deliberately still consulted alongside it by
 * callers that must catch a refusal arriving without a code at all.
 */
export function clerkErrorCode(error: unknown): string | null {
  const clerkError = error as ClerkErrorShape | null;
  return clerkError?.errors?.[0]?.code ?? null;
}

/** Clerk refuses a second sign-in once a session is already active. */
export function isAlreadySignedInError(error: unknown): boolean {
  const message = clerkErrorMessage(error, "").toLowerCase();
  return (
    message.includes("already signed in") ||
    message.includes("already logged in") ||
    message.includes("currently signed in") ||
    message.includes("currently logged in")
  );
}

/**
 * The SignIn resource in memory points at an attempt Clerk no longer has.
 * Signing a leftover session out (or a Fast Refresh) leaves this stale id;
 * the next password tap must start a new attempt instead of showing it.
 */
export function isStaleSignInError(error: unknown): boolean {
  const message = clerkErrorMessage(error, "").toLowerCase();
  return (
    message.includes("no sign in was found") ||
    message.includes("sign_in_not_found") ||
    message.includes("sign in not found")
  );
}

/**
 * Validate the public key without ever echoing its value into an error.
 * Development may use either Clerk instance; a release must use Production.
 */
export function clerkPublishableKey(
  value: string | null | undefined,
  development: boolean,
): string {
  const key = value?.trim() ?? "";
  if (!/^pk_(test|live)_/.test(key)) {
    throw new Error(
      "Missing EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY. Pull the Clerk development environment locally, or set a pk_live_* value in the EAS build environment.",
    );
  }
  if (!development && !key.startsWith("pk_live_")) {
    throw new Error("Release builds require a Clerk publishable key starting pk_live_.");
  }
  return key;
}

/**
 * Extra is the preferred source (`app.config.ts` writes it at prebuild).
 * The static `process.env.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY` read is the
 * Gradle-time fallback: Babel inlines that identifier while bundling, so
 * a release still ships the live value if extra was empty.
 */
export function resolveClerkPublishableKey(
  extra: unknown,
  development: boolean,
): string {
  const fromExtra = typeof extra === "string" ? extra : "";
  return clerkPublishableKey(
    fromExtra || process.env.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY,
    development,
  );
}
