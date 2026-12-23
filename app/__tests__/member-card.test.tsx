import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import { AppState } from "react-native";

import MemberCardScreen from "@/app/my-orgs/card";
import * as api from "@/lib/membershipsApi";
import { useMemberships } from "@/store/memberships";
import { useSession } from "@/store/session";
import { membership } from "@/test/membershipFixtures";
import { monthlyEntry } from "@/test/monthlyMembership";
import { renderScreen } from "@/test/renderScreen";

jest.mock("expo-router", () => {
  const { useEffect } = jest.requireActual("react");
  return { useFocusEffect: (effect: () => void) => useEffect(effect, [effect]) };
});
jest.mock("@/lib/membershipsApi");

const serverTime = "2027-01-01T10:00:00Z";
const issue = jest.mocked(api.issueMemberCard);
const issued = {
  serverTime,
  card: { ...monthlyEntry, name: "Test Member", membershipId: monthlyEntry.id, token: "a".repeat(43), expiresAt: "2027-01-01T10:01:00Z" },
};

beforeEach(() => {
  jest.useFakeTimers();
  useSession.setState({ user: { id: "member", accountType: "individual", role: "client" } as never });
  useMemberships.getState().reset();
  jest.mocked(api.listMemberships).mockResolvedValue({ memberships: [monthlyEntry], matches: [], serverTime });
  issue.mockReset().mockResolvedValue(issued);
});

afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

it("does not issue a card on an old server or for a pending member", async () => {
  jest.mocked(api.listMemberships).mockResolvedValue({
    memberships: [membership(), membership({ id: "pending", logoFileId: null, status: "pending" })],
    matches: [], serverTime,
  });
  await renderScreen(<MemberCardScreen />);
  expect(await screen.findByText("No active member cards available.")).toBeTruthy();
  expect(issue).not.toHaveBeenCalled();
});

it("shows only the selected card and retires its QR by the server deadline, even when refresh fails", async () => {
  issue.mockResolvedValueOnce(issued).mockRejectedValueOnce(new Error("offline"));
  await renderScreen(<MemberCardScreen />);
  expect(await screen.findByLabelText("Member QR for Sample Guild")).toBeTruthy();
  expect(screen.getByText("10% OFF")).toBeTruthy();
  expect(screen.getByText("3 of 4 left this month")).toBeTruthy();
  expect(screen.getByText(/Member ID mem_1/)).toBeTruthy();
  expect(screen.queryByText(issued.card.token)).toBeNull();
  await act(async () => { await jest.advanceTimersByTimeAsync(60000); });
  expect(issue).toHaveBeenCalledTimes(2);
  expect(screen.queryByLabelText(/Member QR/)).toBeNull();
  expect(screen.getByText(/Could not refresh/)).toBeTruthy();
  await fireEvent.press(screen.getByRole("button", { name: "Try again" }));
  expect(await screen.findByLabelText("Member QR for Sample Guild")).toBeTruthy();
  expect(issue).toHaveBeenCalledTimes(3);
  expect(screen.queryByText(/Could not refresh/)).toBeNull();
});

it("clears on background and refreshes on resume and early expiry", async () => {
  // Keep only live subscriptions. A screen may subscribe again on focus.
  const changes = new Set<(state: "active" | "background") => void>();
  jest.spyOn(AppState, "addEventListener").mockImplementation((event, callback) => {
    const change = callback as (state: "active" | "background") => void;
    if (event === "change") changes.add(change);
    return { remove: () => { changes.delete(change); } };
  });
  issue.mockResolvedValueOnce({ serverTime, card: { ...issued.card, expiresAt: "2027-01-01T10:00:03Z" } });
  const view = await renderScreen(<MemberCardScreen />);
  await screen.findByText("Test Member");
  await act(async () => { await jest.advanceTimersByTimeAsync(3000); });
  expect(issue).toHaveBeenCalledTimes(2);
  await act(async () => { changes.forEach((change) => change("background")); });
  await waitFor(() => expect(screen.queryAllByLabelText(/Member QR/)).toHaveLength(0));
  await act(async () => { changes.forEach((change) => change("active")); });
  expect(issue).toHaveBeenCalledTimes(3);
  await view.unmount();
  expect(changes.size).toBe(0);
  await act(async () => { await jest.advanceTimersByTimeAsync(60000); });
  expect(issue).toHaveBeenCalledTimes(3);
});

it("names a member's one organization once, on the card, with no picker under it", async () => {
  await renderScreen(<MemberCardScreen />);
  expect(await screen.findByLabelText("Member QR for Sample Guild")).toBeTruthy();
  expect(screen.getAllByText("Sample Guild")).toHaveLength(1);
  expect(screen.queryByRole("button", { name: "Sample Guild" })).toBeNull();
});

it("replaces the card when the member picks a different organization", async () => {
  const other = membership({ id: "two", label: "Test Club member", logoFileId: null });
  jest.mocked(api.listMemberships).mockResolvedValue({ memberships: [monthlyEntry, other], matches: [], serverTime });
  issue.mockResolvedValueOnce(issued).mockResolvedValueOnce({
    serverTime, card: { ...issued.card, ...other, membershipId: other.id },
  });
  await renderScreen(<MemberCardScreen />);
  await fireEvent.press(await screen.findByText("Test Club"));
  expect(await screen.findByLabelText("Member QR for Test Club")).toBeTruthy();
  expect(screen.queryByLabelText("Member QR for Sample Guild")).toBeNull();
  expect(issue).toHaveBeenLastCalledWith("two");
});
