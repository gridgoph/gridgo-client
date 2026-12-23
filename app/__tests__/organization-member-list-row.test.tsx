import { fireEvent, screen, waitFor } from "@testing-library/react-native";

import MemberListRowScreen from "@/app/organization/member-list-row";
import { useMemberListDraft } from "@/store/memberListDraft";
import { officerApi as api, renderScreen, signInOfficer } from "@/test/organizationScreens";

const mockPush = jest.fn();
const mockBack = jest.fn();
const mockReplace = jest.fn();
const mockDismissTo = jest.fn();
const mockParams: { current: Record<string, string> } = { current: {} };

jest.mock("expo-router", () => ({
  router: {
    push: (...args: unknown[]) => mockPush(...args),
    back: (...args: unknown[]) => mockBack(...args),
    replace: (...args: unknown[]) => mockReplace(...args),
    dismissTo: (...args: unknown[]) => mockDismissTo(...args),
    navigate: jest.fn(),
  },
  useLocalSearchParams: () => mockParams.current,
  useFocusEffect: (effect: () => void | (() => void)) => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { useEffect } = require("react");
    useEffect(effect, [effect]);
  },
}));
jest.mock("@/lib/organizationMembersApi");


beforeEach(() => {
  jest.clearAllMocks();
  signInOfficer();
  mockParams.current = {};
});

it("adds a person with every field empty", async () => {
  await renderScreen(<MemberListRowScreen />);
  expect(screen.getByText("Add a person")).toBeOnTheScreen();
  expect(screen.getByLabelText("Name")).toHaveDisplayValue("");
  expect(screen.getByText("Add to list")).toBeOnTheScreen();
});

it("fixes a row: says what GRIDGO found, and checks only that row", async () => {
  useMemberListDraft.getState().choose("members.csv", [{ name: "Bea Example", contact: "nope", memberSince: "2025-01" }]);
  const key = useMemberListDraft.getState().rows[0]!.key;
  useMemberListDraft.setState({ step: "checked", consent: true, fixes: [{ key, message: "No working email or mobile" }] });
  mockParams.current = { key };
  api.checkMemberList.mockResolvedValue({
    rowCount: 1, readyCount: 1, alreadyListedCount: 0, needsFixCount: 0, needsFix: [], emailCount: 1, mobileCount: 0,
  });
  await renderScreen(<MemberListRowScreen />);
  expect(screen.getByText("No working email or mobile")).toBeOnTheScreen();
  await fireEvent.changeText(screen.getByLabelText("Email or mobile"), "bea@example.com");
  await waitFor(() => expect(screen.getByLabelText("Email or mobile")).toHaveDisplayValue("bea@example.com"));
  expect(screen.getByRole("button", { name: "Check this row" })).toBeDisabled();
  await fireEvent.press(screen.getByRole("checkbox", { checked: false }));
  await fireEvent.press(screen.getByText("Check this row"));
  await waitFor(() =>
    expect(api.checkMemberList).toHaveBeenCalledWith([{ name: "Bea Example", contact: "bea@example.com", memberSince: "2025-01" }]),
  );
  await waitFor(() => expect(mockBack).toHaveBeenCalled());
});

it("does not let a stale edit link turn into a new person with the previous contact", async () => {
  useMemberListDraft.getState().choose("members.csv", [{ name: "Existing", contact: "old@example.com", memberSince: "2024-03" }]);
  mockParams.current = { key: useMemberListDraft.getState().rows[0]!.key };
  const result = await renderScreen(<MemberListRowScreen />);
  expect(await screen.findByDisplayValue("old@example.com")).toBeOnTheScreen();
  mockParams.current = { key: "no-longer-present" };
  await result.rerender(<MemberListRowScreen />);
  expect(screen.queryByDisplayValue("old@example.com")).toBeNull();
  expect(screen.queryByText("Add to list")).toBeNull();
  expect(screen.getByText("Back to list")).toBeOnTheScreen();
});

it("does not preserve an invalid calendar day that the month controls cannot edit", async () => {
  useMemberListDraft.getState().choose("members.csv", [{ name: "Sample", contact: "sample@example.com", memberSince: "2024-02-31" }]);
  mockParams.current = { key: useMemberListDraft.getState().rows[0]!.key };
  await renderScreen(<MemberListRowScreen />);
  await fireEvent.press(await screen.findByText("Save change"));
  expect(useMemberListDraft.getState().rows[0]!.memberSince).toBe("2024-02");
});
