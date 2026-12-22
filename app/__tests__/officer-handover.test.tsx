import { act, fireEvent, render, screen } from "@testing-library/react-native";
import type { ReactElement } from "react";
import { SafeAreaProvider } from "react-native-safe-area-context";

import OfficerHandoverScreen from "@/app/officer-handover";
import { getOrganization, type ClientOrganization } from "@/lib/api";
import { useClientApplication } from "@/store/clientApplication";
import { useOrganization } from "@/store/organization";
import { useSession } from "@/store/session";

jest.mock("expo-router", () => ({ router: { back: jest.fn(), push: jest.fn() } }));
jest.mock("expo-document-picker", () => ({ getDocumentAsync: jest.fn() }));
jest.mock("@/lib/api", () => {
  const actual = jest.requireActual("@/lib/api");
  return { ...actual, getOrganization: jest.fn(), getApplicationChecklist: jest.fn(async () => ({ businessPermitRequired: false })) };
});

const OFFICER = {
  id: "u1", email: "pta@school.edu.ph", name: "Ana Reyes", role: "client", accountType: "organization",
  approvalCase: { id: "apc_1", kind: "business_client", status: "approved", version: 7 },
} as const;

const ORGANIZATION: ClientOrganization = {
  userId: "u1",
  name: "Grade 10 PTA",
  school: "DCNHS",
  email: "pta@school.edu.ph",
  currentOfficer: { id: "officer_1", fullName: "Ana Reyes", verifiedAt: "2026-07-01T00:00:00Z" },
  confirmedAt: null,
  nextConfirmationAt: null,
  confirmationRequestedAt: null,
  approvalCase: { id: "apc_1", status: "approved", version: 7 },
  actions: ["confirm_officer", "change_officer"],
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

it("loads the organization on a cold link and waits for a permitted record", async () => {
  useSession.setState({ user: OFFICER, signingOut: false });
  useOrganization.getState().reset();
  let finish!: (record: ClientOrganization) => void;
  jest.mocked(getOrganization).mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
  await renderInSafeArea(<OfficerHandoverScreen />);
  expect(screen.queryByLabelText("Full name")).toBeNull();
  await act(async () => { finish(ORGANIZATION); });
  expect(screen.getByText("Who is the new officer?")).toBeOnTheScreen();
  await act(async () => useSession.setState({ user: { ...OFFICER, id: "other", accountType: "individual" } }));
  expect(screen.queryByLabelText("Full name")).toBeNull();
  expect(screen.getByText("Application unavailable")).toBeOnTheScreen();
});

it.each([
  { ...ORGANIZATION, actions: ["confirm_officer"] },
  { ...ORGANIZATION, currentOfficer: null },
  { ...ORGANIZATION, approvalCase: { ...ORGANIZATION.approvalCase!, status: "suspended" as const } },
])("does not collect private details without an authorized handover %#", async (organization) => {
  useSession.setState({ user: OFFICER, signingOut: false });
  useOrganization.getState().adopt(organization);
  await renderInSafeArea(<OfficerHandoverScreen />);
  expect(screen.getByText("Application unavailable")).toBeOnTheScreen();
  expect(screen.queryByLabelText("Full name")).toBeNull();
});

it("blocks a second handover while the first is under review", async () => {
  useSession.setState({ user: OFFICER, signingOut: false });
  useOrganization.getState().adopt({
    ...ORGANIZATION, approvalCase: { ...ORGANIZATION.approvalCase!, status: "pending", version: 8 },
  });
  await renderInSafeArea(<OfficerHandoverScreen />);
  expect(screen.getByText("Officer change in review")).toBeOnTheScreen();
  expect(screen.queryByLabelText("Full name")).toBeNull();
});

it("starts at the new officer and says the current one stays until Operations approves", async () => {
  useSession.setState({
    user: OFFICER,
    source: "clerk",
    loading: false,
    error: null,
  });
  useOrganization.setState({ organization: ORGANIZATION, ownerId: "u1", status: "ready" });
  useClientApplication.getState().reset();

  await renderInSafeArea(<OfficerHandoverScreen />);

  expect(screen.getByText("Who is the new officer?")).toBeTruthy();
  expect(screen.getByText(/Ana Reyes stays responsible until Operations approves the change/)).toBeTruthy();
  // A new person: nothing of the current officer is filled in.
  expect(screen.getByLabelText("Full name").props.value).toBe("");
  expect(useClientApplication.getState().expectedVersion).toBe(7);
  await fireEvent.press(screen.getByText("Continue"));
  expect(screen.getByText("Use the name on the ID.")).toBeOnTheScreen();
  await fireEvent.changeText(screen.getByLabelText("Full name"), "Sam QA");
  expect(screen.queryByText("Use the name on the ID.")).toBeNull();
  expect(screen.getByText("Use the address on the ID.")).toBeOnTheScreen();
  await fireEvent.changeText(screen.getByLabelText("Date of birth"), "20040919");
  expect(useClientApplication.getState().draft.person.dateOfBirth).toBe("2004-09-19");
});

it("moves an expired review back to email without requesting another code or erasing answers", async () => {
  jest.useFakeTimers();
  try {
    useSession.setState({
      user: OFFICER,
      loading: false, source: "clerk",
    });
    useOrganization.setState({ organization: ORGANIZATION, ownerId: "u1", status: "ready" });
    await renderInSafeArea(<OfficerHandoverScreen />);
    await act(() => {
      useClientApplication.getState().editPerson({ fullName: "Sam QA" });
      useClientApplication.setState({
        index: 3,
        email: { phase: "verified", expiresAt: new Date(Date.now() + 5_000).toISOString(), resendAfter: null, code: "", error: null },
      });
    });
    expect(screen.getByText("Send for review")).toBeOnTheScreen();
    expect(screen.getByText(/Submit by .*Manila time/)).toBeOnTheScreen();
    await act(() => jest.advanceTimersByTime(5_100));
    expect(screen.queryByText("Send for review")).toBeNull();
    await fireEvent.press(screen.getByText("Verify email again"));
    expect(screen.getByText("Code expired")).toBeOnTheScreen();
    expect(screen.getByRole("button", { name: "Send new code" })).toBeEnabled();
    expect(useClientApplication.getState().draft.person.fullName).toBe("Sam QA");
  } finally {
    jest.useRealTimers();
  }
});
