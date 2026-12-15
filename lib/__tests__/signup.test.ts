import {
  ACCOUNT_TYPES,
  canSubmitSignup,
  checkSignupField,
  clerkActivateInput,
  EMPTY_SIGNUP,
  firstProfileProblem,
  firstSignupProblem,
  MIN_PASSWORD_LENGTH,
  needsClientProfile,
  needsOrgName,
  PASSWORD_RULE,
  newPasswordProblem,
  signupInput,
  type SignupFields,
} from "@/lib/signup";

function fields(overrides: Partial<SignupFields> = {}): SignupFields {
  return {
    ...EMPTY_SIGNUP,
    name: "Ana Santos",
    email: "ana@company.com",
    phone: "0917 123 4567",
    password: "Printit-2026-davao",
    ...overrides,
  };
}

describe("account types", () => {
  it("offers the three the API stores", () => {
    expect(ACCOUNT_TYPES.map((option) => option.value)).toEqual([
      "individual",
      "business",
      "organization",
    ]);
  });

  it("calls the individual account what the captain calls it", () => {
    // The API stores `individual` and accepts `personal` as an input alias;
    // the person filling the form thinks "personal".
    expect(ACCOUNT_TYPES[0].label).toBe("Personal");
    expect(ACCOUNT_TYPES[0].value).toBe("individual");
  });

  it("asks for a name only where the API requires one", () => {
    expect(needsOrgName("individual")).toBe(false);
    expect(needsOrgName("business")).toBe(true);
    expect(needsOrgName("organization")).toBe(true);
  });
});

describe("checkSignupField", () => {
  it("passes a complete personal account", () => {
    expect(canSubmitSignup(fields())).toBe(true);
  });

  it("requires the organization name for a business, and not otherwise", () => {
    expect(canSubmitSignup(fields({ accountType: "business" }))).toBe(false);
    expect(
      canSubmitSignup(fields({ accountType: "business", orgName: "Davao Events Co." })),
    ).toBe(true);
    expect(canSubmitSignup(fields({ accountType: "organization" }))).toBe(false);
    // An organization name typed then switched to personal never blocks.
    expect(canSubmitSignup(fields({ accountType: "individual", orgName: "" }))).toBe(true);
  });

  it("counts Unicode code points and accepts an eight-character password", () => {
    expect(MIN_PASSWORD_LENGTH).toBe(8);
    expect(PASSWORD_RULE).toBe("At least 8 characters, 1 capital, 1 symbol");
    expect(newPasswordProblem("A!1234😀")).toBe("Use at least 8 characters.");
    expect(newPasswordProblem("É!12345😀")).toBeNull();
    expect(canSubmitSignup(fields({ password: "ABCDEFG!" }))).toBe(true);
  });

  it.each([
    ["lowercase!", "Add a capital letter."],
    ["Upper123", "Add a symbol, like ! or #."],
    ["Upper123 ", "Add a symbol, like ! or #."],
    ["Upper123\\", "Add a symbol, like ! or #."],
    ["Upper123★", "Add a symbol, like ! or #."],
  ])("explains the missing requirement for %s", (password, reason) => {
    expect(checkSignupField("password", fields({ password }))).toEqual({ ok: false, reason });
  });

  it("accepts all 31 permitted ASCII symbols", () => {
    for (const symbol of "!\"#$%&'()*+,-./:;<=>?@[]^_`{|}~") {
      expect(newPasswordProblem("Abcdefg" + symbol)).toBeNull();
    }
  });

  it("accepts every address the API would, and no fewer", () => {
    expect(checkSignupField("email", fields({ email: "ana+jobs@sub.company.ph" })).ok).toBe(true);
    expect(checkSignupField("email", fields({ email: "ana" })).ok).toBe(false);
    expect(checkSignupField("email", fields({ email: "ana@company" })).ok).toBe(false);
  });

  it("explains the fix and never returns a code", () => {
    const problems = [
      checkSignupField("name", fields({ name: " " })).reason,
      checkSignupField("email", fields({ email: "" })).reason,
      checkSignupField("phone", fields({ phone: "" })).reason,
      checkSignupField("password", fields({ password: "" })).reason,
      checkSignupField("orgName", fields({ accountType: "business" })).reason,
    ];
    for (const reason of problems) {
      expect(reason).toBeTruthy();
      expect(reason).not.toMatch(/^[a-z_]+$/);
      expect(reason).not.toMatch(/[a-z]+_[a-z]+/);
    }
  });
});

describe("firstSignupProblem", () => {
  it("names one thing at a time, from the top of the form", () => {
    expect(firstSignupProblem(fields({ name: "", email: "" }))).toMatch(/name/i);
    expect(firstSignupProblem(fields({ email: "" }))).toMatch(/email/i);
    expect(firstSignupProblem(fields())).toBeNull();
  });
});

describe("signupInput", () => {
  it("sends exactly what POST /auth/signup wants", () => {
    expect(
      signupInput(fields({ accountType: "business", orgName: "  Davao Events Co. " })),
    ).toEqual({
      email: "ana@company.com",
      password: "Printit-2026-davao",
      name: "Ana Santos",
      phone: "0917 123 4567",
      accountType: "business",
      orgName: "Davao Events Co.",
    });
  });

  it("normalises the email the way the API stores it", () => {
    expect(signupInput(fields({ email: "  Ana@Company.COM " })).email).toBe("ana@company.com");
  });

  it("omits the organization name a personal account has no use for", () => {
    const input = signupInput(fields({ accountType: "individual", orgName: "Leftover Co." }));
    expect(input).not.toHaveProperty("orgName");
  });
});

describe("client profile completion", () => {
  it("asks Google users only for the lockup the rest of the app reads", () => {
    expect(needsClientProfile({ accountType: undefined, orgName: undefined })).toBe(true);
    expect(needsClientProfile({ accountType: "individual" })).toBe(false);
    expect(needsClientProfile({ accountType: "business" })).toBe(true);
    expect(needsClientProfile({ accountType: "business", orgName: "Davao Events Co." })).toBe(
      false,
    );
  });

  it("reuses the signup org-name rule and activate body", () => {
    expect(firstProfileProblem({ accountType: "business", orgName: "" })).toMatch(/business name/i);
    expect(clerkActivateInput({ accountType: "individual", orgName: "Leftover" })).toEqual({
      accountType: "individual",
    });
    expect(
      clerkActivateInput({ accountType: "organization", orgName: "  San Pedro Parish  " }),
    ).toEqual({
      accountType: "organization",
      orgName: "San Pedro Parish",
    });
  });
});
