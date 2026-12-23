import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import type { ReactElement } from "react";
import { SafeAreaProvider } from "react-native-safe-area-context";

import SignupScreen from "@/app/(auth)/signup";
import { useEnrollmentConsent } from "@/store/enrollmentConsent";
import { useSession } from "@/store/session";
import { markSignupPending, signupInterrupted, useSignupFlow } from "@/store/signupFlow";
import { holdLegalLibrary } from "@/test/legalGate";

const mockSignUp = {
  emailAddress: "julian@example.com",
  reset: jest.fn(),
  status: "missing_requirements",
  unverifiedFields: ["email_address"],
  missingFields: [] as string[],
  existingSession: null as { sessionId: string } | null,
  password: jest.fn(),
  finalize: jest.fn(),
  verifications: {
    emailAddress: { strategy: "", status: "" },
    sendEmailCode: jest.fn(),
    verifyEmailCode: jest.fn(),
  },
};

jest.mock("@clerk/expo", () => ({
  useSignUp: () => ({ signUp: mockSignUp, fetchStatus: "idle" }),
  useAuth: () => ({
    isSignedIn: false,
    isLoaded: true,
    getToken: jest.fn(async () => "clerk-jwt"),
    sessionId: null,
  }),
  useClerk: () => ({
    setActive: jest.fn(async () => undefined),
    signOut: jest.fn(async () => undefined),
  }),
}));

jest.mock("expo-router", () => ({
  Redirect: () => null,
  useRouter: () => ({
    push: jest.fn(),
    replace: jest.fn(),
    back: jest.fn(),
    canGoBack: () => true,
  }),
}));

jest.mock("expo-router/react-navigation", () => ({
  usePreventRemove: jest.fn(),
}));

function renderInSafeArea(ui: ReactElement) {
  return render(ui, {
    wrapper: ({ children }) => (
      <SafeAreaProvider
        initialMetrics={{
          frame: { x: 0, y: 0, width: 390, height: 844 },
          insets: { top: 47, left: 0, right: 0, bottom: 34 },
        }}
      >
        {children}
      </SafeAreaProvider>
    ),
  });
}

describe("SignupScreen", () => {
  beforeEach(() => {
    markSignupPending(false);
    useSignupFlow.getState().reset();
    // Ticked by the person in real life; preset here (one press per test).
    useSignupFlow.getState().setConsent({ agreed: true, adult: true, guardian: false, marketing: false });
    holdLegalLibrary();
    useSession.setState({
      user: null,
      loading: false,
      error: null,
      source: null,
      pendingClerkProfile: false,
      justProvisioned: false,
      signingOut: false,
    });
    mockSignUp.verifications.emailAddress = { strategy: "", status: "" };
    mockSignUp.status = "missing_requirements";
    mockSignUp.unverifiedFields = ["email_address"];
    mockSignUp.missingFields = [];
    mockSignUp.existingSession = null;
    mockSignUp.password.mockReset().mockResolvedValue({ error: null });
    mockSignUp.finalize.mockReset().mockResolvedValue({ error: null });
    mockSignUp.verifications.sendEmailCode.mockReset().mockResolvedValue({ error: null });
    mockSignUp.verifications.verifyEmailCode.mockReset().mockResolvedValue({ error: null });
  });

  it("shows the approved four-field client form", async () => {
    await renderInSafeArea(<SignupScreen />);

    expect(screen.getByText("Create Account")).toBeTruthy();
    expect(screen.getByLabelText("Full name")).toBeTruthy();
    expect(screen.getByLabelText("Email")).toBeTruthy();
    expect(screen.getByLabelText("Password")).toBeTruthy();
    expect(screen.getByLabelText("Confirm password")).toBeTruthy();
    expect(screen.queryByText(/^Supplier$/)).toBeNull();
    expect(screen.queryByText(/^Rider$/)).toBeNull();
  });

  it("wires each Next key without submitting or checking the optional invite", async () => {
    await renderInSafeArea(<SignupScreen />);
    for (const name of ["Full name", "Email", "Password"]) {
      const input = screen.getByLabelText(name);
      expect(input.props.returnKeyType).toBe("next");
      expect(input.props.onSubmitEditing).toEqual(expect.any(Function));
      await fireEvent(input, "submitEditing");
    }
    expect(mockSignUp.password).not.toHaveBeenCalled();
    expect(screen.getByLabelText("Confirm password").props.returnKeyType).toBe("go");
  });

  it("resumes an open Clerk code only after a fresh agreement, without another password", async () => {
    markSignupPending(true);
    useSession.setState({ signingOut: true, error: "Previous attempt" });
    useSignupFlow.getState().reset();
    useEnrollmentConsent.getState().clear();
    mockSignUp.verifications.emailAddress = { strategy: "email_code", status: "unverified" };
    await renderInSafeArea(<SignupScreen />);
    expect(await screen.findByText("Continue with code")).toBeDisabled();
    expect(screen.getByText(/ju•••@example.com/)).toBeTruthy();
    expect(screen.queryByText(/julian@example.com/)).toBeNull();
    expect(screen.getByText("Start over")).toBeTruthy();
    expect(screen.queryByLabelText("Password")).toBeNull();
    expect(useEnrollmentConsent.getState().choice).toBeNull();
    await act(async () => {
      useSignupFlow.getState().setConsent({ agreed: true, adult: true, guardian: false, marketing: false });
    });
    await fireEvent.press(screen.getByText("Continue with code"));
    expect(await screen.findByLabelText("Verification code")).toBeTruthy();
    expect(screen.getByText(/ju•••@example.com/)).toBeTruthy();
    expect(screen.queryByText(/julian@example.com/)).toBeNull();
    expect(screen.getByText("Start over")).toBeTruthy();
    expect(useSession.getState()).toMatchObject({ signingOut: false, error: null });
    expect(mockSignUp.password).not.toHaveBeenCalled();
    expect(mockSignUp.verifications.sendEmailCode).not.toHaveBeenCalled();
    expect(useEnrollmentConsent.getState().choice?.kind).toBe("versioned");
    expect(await signupInterrupted()).toBe(true);
  });

  it("does not bring back a discarded attempt even if Clerk restores it", async () => {
    markSignupPending(true);
    mockSignUp.verifications.emailAddress = { strategy: "email_code", status: "unverified" };
    const view = await renderInSafeArea(<SignupScreen />);
    await fireEvent.press(await screen.findByText("Start over"));
    expect(await signupInterrupted()).toBe(false);
    await view.unmount();
    await renderInSafeArea(<SignupScreen />);
    expect(await screen.findByText("Create Account")).toBeTruthy();
    expect(screen.queryByText("Continue with code")).toBeNull();
  });

  it("clears an interrupted sign-up when a client signs in instead", async () => {
    markSignupPending(true);
    useSession.getState().adoptClerkUser({
      id: "u-client", email: "ana@example.com", name: "Ana", role: "client", accountType: "individual",
    });
    expect(await signupInterrupted()).toBe(false);
  });

  it("explains why a lost Clerk attempt needs a new code and shows empty fields", async () => {
    useSignupFlow.getState().reset();
    markSignupPending(true);
    mockSignUp.unverifiedFields = [];
    await renderInSafeArea(<SignupScreen />);
    expect(await screen.findByText(/get a new code/)).toBeTruthy();
    expect(screen.getByLabelText("Password").props.value).toBe("");
    expect(screen.getByLabelText("Email").props.value).toBe("");
    expect(screen.queryByLabelText("Verification code")).toBeNull();
    expect(useSignupFlow.getState().consent.agreed).toBe(false);
    markSignupPending(false);
  });

  it("starts email verification after Clerk accepts the account", async () => {
    await renderInSafeArea(<SignupScreen />);
    fireEvent.changeText(screen.getByLabelText("Full name"), "Ana Santos");
    fireEvent.changeText(screen.getByLabelText("Email"), "ana@company.com");
    fireEvent.changeText(screen.getByLabelText("Password"), "Eight-ok");
    fireEvent.changeText(screen.getByLabelText("Confirm password"), "Eight-ok");
    await waitFor(() =>
      expect(screen.getByLabelText("Confirm password").props.value).toBe(
        "Eight-ok",
      ),
    );

    fireEvent.press(screen.getByRole("button", { name: "Sign Up" }));

    await waitFor(() => expect(mockSignUp.password).toHaveBeenCalled());
    expect(mockSignUp.password).toHaveBeenCalledWith({
      emailAddress: "ana@company.com",
      password: "Eight-ok",
      firstName: "Ana",
      lastName: "Santos",
    });
    expect(mockSignUp.verifications.sendEmailCode).toHaveBeenCalled();
  });
});
