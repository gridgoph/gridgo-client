import { clerkDuplicateEmailError, clerkErrorMessage, clerkPasswordError } from "@/lib/clerkAuth";

describe("Clerk sign-up errors", () => {
  it("finds the duplicate email in either order alongside a password refusal", () => {
    const password = { code: "form_password_pwned", message: "Choose a different password." };
    const duplicate = { code: "form_identifier_exists", longMessage: "This email is taken." };
    expect(clerkDuplicateEmailError({ errors: [password, duplicate] })).toBe(duplicate.longMessage);
    expect(clerkDuplicateEmailError({ errors: [duplicate, password] })).toBe(duplicate.longMessage);
    expect(clerkDuplicateEmailError({ errors: [password] })).toBeNull();
    expect(clerkDuplicateEmailError({ errors: [{ code: duplicate.code }] })).toBe(
      "That email address is already registered. Sign in instead.",
    );
  });

  it("turns a taken email into a next step, never an internal code", () => {
    expect(
      clerkErrorMessage(
        {
          errors: [
            {
              code: "form_identifier_exists",
              longMessage: "That email address is already registered. Sign in instead.",
            },
          ],
        },
        "Could not create account.",
      ),
    ).toBe("That email address is already registered. Sign in instead.");
  });
});

describe("Clerk new-password errors", () => {
  it("uses the matching field's own explanation even when it comes second", () => {
    const message = "This password has been found in a breach.";
    expect(clerkPasswordError({
      errors: [
        { code: "form_identifier_exists", message: "Email already registered." },
        { code: "form_password_pwned", message: "Weak password", longMessage: message },
      ],
    })).toBe(message);
  });

  it.each(["password", "new_password"])("recognizes the %s parameter", (paramName) => {
    expect(clerkPasswordError({
      errors: [{ meta: { paramName }, message: "Choose a different one." }],
    })).toBe("Choose a different one.");
  });

  it("keeps unrelated failures off the new password field", () => {
    expect(clerkPasswordError(new Error("Too many password reset requests."))).toBeNull();
    expect(clerkPasswordError({
      errors: [{ code: "form_password_incorrect", message: "Incorrect password." }],
    })).toBeNull();
    expect(clerkPasswordError({
      errors: [{ code: "form_password_validation_failed", meta: { paramName: "password" } }],
    })).toBeNull();
  });
});
