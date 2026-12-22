import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { router } from "expo-router";
import type { ReactElement } from "react";
import { SafeAreaProvider } from "react-native-safe-area-context";

import BusinessApplyScreen from "@/app/business-apply";
import { useClientApplication } from "@/store/clientApplication";
import { useOrganization } from "@/store/organization";
import { useSession } from "@/store/session";

const mockParams: { mode?: string } = {};

jest.mock("expo-router", () => ({
  router: { back: jest.fn(), push: jest.fn(), dismissTo: jest.fn() },
  useLocalSearchParams: () => mockParams,
}));

jest.mock("expo-document-picker", () => ({ getDocumentAsync: jest.fn() }));

jest.mock("@/lib/api", () => {
  const actual = jest.requireActual("@/lib/api");
  return { ...actual, getClientApplication: jest.fn(async () => ({ application: null, approvalCase: null })), getApplicationChecklist: jest.fn(async () => ({ businessPermitRequired: false })) };
});

const CLIENT = {
  id: "u1",
  email: "pta@school.edu.ph",
  name: "Ana Reyes",
  role: "client" as const,
  phone: "+639171234567",
  accountType: "individual" as const,
  version: 3,
};

const ORGANIZATION = {
  userId: "u1", name: "Grade 10 PTA", email: CLIENT.email, school: "DCNHS", currentOfficer: null,
  confirmedAt: null, nextConfirmationAt: null, confirmationRequestedAt: null, actions: ["submit_application"],
  approvalCase: { id: "apc_1", status: "approved" as const, version: 4 },
};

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

/*
  Render-only. The steps themselves — what each checks, what is sent, how a
  refusal lands — are asserted against `store/clientApplication.ts` and
  `lib/clientApplication.ts`, because this stack empties every later render in
  a file once a press drives an async store update (see AGENTS.md).
*/
describe("the account application", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    delete mockParams.mode;
    useOrganization.getState().reset();
    useClientApplication.getState().reset();
    useSession.setState({ user: CLIENT, source: "clerk", loading: false, error: null });
  });

  it("opens on the two tracks, organization first, with the steps numbered", async () => {
    await renderInSafeArea(<BusinessApplyScreen />);

    expect(screen.getByText("Who is this account for?")).toBeTruthy();
    expect(screen.getByLabelText("Organization")).toBeTruthy();
    expect(screen.getByLabelText("Business")).toBeTruthy();
    expect(screen.getByLabelText("School")).toBeTruthy();
    expect(screen.getByRole("progressbar", { name: "Step 1 of 5: About" })).toBeTruthy();
    await fireEvent.press(screen.getByLabelText("Business"));
    expect(screen.getByRole("progressbar", { name: "Step 1 of 4: About" })).toBeTruthy();
  });

  it("shows a pending application as with Operations, with a way to resend it complete", async () => {
    useSession.setState({
      user: {
        ...CLIENT,
        approvalCase: { id: "apc_1", kind: "business_client", status: "pending", version: 1 },
      },
    });
    await renderInSafeArea(<BusinessApplyScreen />);

    expect(screen.getByText("Application sent")).toBeTruthy();
    expect(screen.getByText("Open the application")).toBeTruthy();
  });

  it.each(["while open", "on return"])("opens the organization after approval %s", async (when) => {
    const approved = {
      ...CLIENT,
      accountType: "organization" as const,
      approvalCase: { id: "apc_1", kind: "business_client", status: "approved", version: 2 } as const,
    };
    jest.useFakeTimers();
    try {
      useSession.setState({ user: when === "on return" ? approved : {
        ...CLIENT, approvalCase: { ...approved.approvalCase, status: "pending" },
      } });
      await renderInSafeArea(<BusinessApplyScreen />);
      if (when === "while open") {
        expect(screen.getByText("Application sent")).toBeTruthy();
        await act(async () => useSession.setState({ user: approved }));
      }
      expect(screen.getByText("Application approved")).toBeTruthy();
      expect(screen.queryByText("Who is this account for?")).toBeNull();
      expect(screen.queryByText("Open the application")).toBeNull();
      await act(async () => { jest.advanceTimersByTime(2000); });
      expect(router.dismissTo).not.toHaveBeenCalled();
      expect(screen.getByText(/view its statements/)).toBeTruthy();
      await fireEvent.press(screen.getByText("Open organization"));
      expect(router.dismissTo).toHaveBeenCalledWith("/(tabs)/organizations");
    } finally {
      jest.useRealTimers();
    }
  });

  it("verifies an approved organization's first officer without asking which track", async () => {
    mockParams.mode = "first_officer";
    useSession.setState({
      user: {
        ...CLIENT,
        accountType: "organization",
        orgName: "Grade 10 PTA",
        approvalCase: { id: "apc_1", kind: "business_client", status: "approved", version: 4 },
      },
    });
    useOrganization.getState().adopt(ORGANIZATION);
    await renderInSafeArea(<BusinessApplyScreen />);

    expect(screen.getByText("Confirm your organization")).toBeTruthy();
    expect(screen.queryByLabelText("Business")).toBeNull();
    expect(useClientApplication.getState().expectedVersion).toBe(4);
  });
  it("keeps the first officer route closed on a personal account", async () => {
    mockParams.mode = "first_officer";
    await renderInSafeArea(<BusinessApplyScreen />);
    expect(screen.getByText("Application unavailable")).toBeOnTheScreen();
    expect(screen.queryByText("Confirm your organization")).toBeNull();
  });

  it("corrects a pending officer change without asking to rename the organization", async () => {
    const approvalCase = { id: "apc_1", kind: "business_client", status: "pending", version: 5 } as const;
    useSession.setState({ user: { ...CLIENT, accountType: "organization", approvalCase } });
    useOrganization.getState().adopt({
      ...ORGANIZATION, approvalCase, actions: ["change_officer", "confirm_officer"],
      currentOfficer: { id: "officer_1", fullName: "Ana Reyes", verifiedAt: "2026-07-01T00:00:00Z" },
    });
    await renderInSafeArea(<BusinessApplyScreen />);
    await fireEvent.press(screen.getByText("Open the application"));
    expect(await screen.findByText("Who is the new officer?")).toBeOnTheScreen();
    expect(screen.queryByLabelText("School")).toBeNull();
    expect(useClientApplication.getState()).toMatchObject({ mode: "handover", expectedVersion: 5 });
  });

  // Last in the file: moving the step from outside React spends the render budget.
  it("lists every required document for the track, with who can see them", async () => {
    await renderInSafeArea(<BusinessApplyScreen />);
    useClientApplication.setState({ index: 2 });

    expect(await screen.findByText("Add your documents")).toBeTruthy();
    expect(screen.getByText("0 of 3 required added")).toBeTruthy();
    expect(screen.getByText("Primary government ID")).toBeTruthy();
    expect(screen.getByText("Student ID")).toBeTruthy();
    expect(screen.getByText("Proof of enrolment")).toBeTruthy();
    expect(screen.getByText("School recognition certificate")).toBeTruthy();
    expect(screen.getByText(/Only GRIDGO Operations can open these files/)).toBeTruthy();
  });

});
