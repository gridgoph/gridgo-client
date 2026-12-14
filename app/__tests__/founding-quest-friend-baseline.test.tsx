import { screen, waitFor } from "@testing-library/react-native";

import FoundingTesterScreen from "@/app/founding-tester";
import { useFoundingTester } from "@/store/foundingTester";
import { STEPS_TWO_DONE, setUpTester, summaryWith } from "@/test/foundingTesterScreen";
import { renderScreen } from "@/test/renderScreen";

/**
 * Friend joined is for a new sign-up only (client#571). On a first visit the
 * Invite a friend count can answer before the Founding Tester read; a friend
 * who joined months ago must then be recorded as history, never popped.
 */

jest.mock("expo-router", () => ({
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), back: jest.fn() }),
  useFocusEffect: (effect: () => void) => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { useEffect } = require("react");
    useEffect(effect, [effect]);
  },
}));

let releaseInvites: () => void = () => {};

jest.mock("@/lib/api", () => {
  const actual = jest.requireActual("@/lib/api");
  return {
    ...actual,
    listOrders: jest.fn(async () => []),
    getHomeSummary: jest.fn(async () => null),
    getFoundingTester: jest.fn(),
    getAccount: jest.fn(() => new Promise(() => {})),
    listOpenSurveys: jest.fn(async () => ({ surveys: [] })),
    getExpressGuide: jest.fn(async () => null),
    getInviteFriend: jest.fn(async () => ({ enabled: true, counts: { downloaded: 0 } })),
  };
});

// eslint-disable-next-line @typescript-eslint/no-require-imports
const api = require("@/lib/api");

it("records an old friend as history when the sign-up count lands before the invites", async () => {
  setUpTester(STEPS_TWO_DONE);
  api.getHomeSummary.mockResolvedValue(summaryWith({ bugReport: { rewardAvailable: true, amountMinor: 1500 } }));
  api.getFoundingTester.mockImplementation(
    () =>
      new Promise((resolve) => {
        releaseInvites = () =>
          resolve({
            serverTime: "2026-12-10T08:00:00.000Z",
            foundingTester: STEPS_TWO_DONE,
            invites: { code: "ABC", link: "https://gridgo.example/i/ABC", invited: 1, joined: 1, completed: 0 },
          });
      }),
  );

  await renderScreen(<FoundingTesterScreen />);
  await waitFor(() => expect(useFoundingTester.getState().friendsDownloaded).toBe(0));
  // The sign-up count alone sets no friend baseline.
  expect(useFoundingTester.getState().questMemory.u1?.friendBonusSeen).toBeUndefined();

  releaseInvites();
  await waitFor(() => expect(useFoundingTester.getState().questMemory.u1?.friendBonusSeen).toBe(true));
  expect(screen.queryByTestId("quest-modal-friend_joined")).toBeNull();
});

const noInvites = { code: null, link: null, invited: 0, joined: 0, completed: 0 };

it("does not pop for an existing sign-up when the legacy invite counts arrive first", async () => {
  setUpTester(STEPS_TWO_DONE);
  api.getFoundingTester.mockResolvedValue({ foundingTester: STEPS_TWO_DONE, invites: noInvites });
  let finish!: () => void;
  api.getInviteFriend.mockImplementationOnce(
    () => new Promise((resolve) => {
      finish = () => resolve({ enabled: true, counts: { downloaded: 1 } });
    }),
  );

  await renderScreen(<FoundingTesterScreen />);
  await waitFor(() => expect(useFoundingTester.getState().invites).toEqual(noInvites));
  expect(useFoundingTester.getState().questMemory.u1?.friendBonusSeen).toBeUndefined();
  finish();
  await waitFor(() => expect(useFoundingTester.getState().questMemory.u1?.friendBonusSeen).toBe(true));
  expect(screen.queryByTestId("quest-modal-friend_joined")).toBeNull();
});

it.each([
  ["disabled", false],
  ["missing", false],
  ["offline", undefined],
  ["missing its switch", undefined],
] as const)("handles a sign-up count that is %s on first visit", async (mode, seen) => {
  setUpTester(STEPS_TWO_DONE);
  api.getFoundingTester.mockResolvedValue({ foundingTester: STEPS_TWO_DONE, invites: noInvites });
  if (mode === "disabled") api.getInviteFriend.mockResolvedValueOnce({ enabled: false, counts: { downloaded: 1 } });
  else if (mode === "missing its switch") api.getInviteFriend.mockResolvedValueOnce({ counts: { downloaded: 1 } });
  else api.getInviteFriend.mockRejectedValueOnce(mode === "missing" ? new api.ApiError(404, {}) : new Error("Offline"));

  await renderScreen(<FoundingTesterScreen />);
  await waitFor(() => expect(useFoundingTester.getState().invites).toEqual(noInvites));
  expect(useFoundingTester.getState().questMemory.u1?.friendBonusSeen).toBe(seen);
  expect(screen.queryByTestId("quest-bonus-friend")).toBeNull();
});
