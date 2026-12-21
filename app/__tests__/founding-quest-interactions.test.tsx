import { fireEvent, screen, waitFor, within } from "@testing-library/react-native";

import FoundingTesterScreen from "@/app/founding-tester";
import { foundingTesterView } from "@/lib/foundingTester";
import { useFoundingTester } from "@/store/foundingTester";
import { EARNED, STEPS_TWO_DONE, setUpTester, summaryWith } from "@/test/foundingTesterScreen";
import { renderScreen } from "@/test/renderScreen";

/**
 * Interactive quest screen tests (client#571):
 * upgrade tile inspection, tap-to-play (Xeno + combo x10, Durian, Mt. Apo),
 * help modal, and once-only Level clear / Quest complete / bonus pop-ups.
 */

jest.mock("expo-router", () => ({
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), back: jest.fn() }),
  useFocusEffect: (effect: () => void) => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { useEffect } = require("react");
    useEffect(effect, [effect]);
  },
}));

jest.mock("@/lib/api", () => {
  const actual = jest.requireActual("@/lib/api");
  return {
    ...actual,
    listOrders: jest.fn(async () => []),
    getHomeSummary: jest.fn(async () => null),
    getFoundingTester: jest.fn(async () => null),
    getAccount: jest.fn(() => new Promise(() => {})),
    listOpenSurveys: jest.fn(async () => ({ surveys: [] })),
    getExpressGuide: jest.fn(async () => null),
    getInviteFriend: jest.fn(async () => ({ enabled: false })),
  };
});

// eslint-disable-next-line @typescript-eslint/no-require-imports
const api = require("@/lib/api");

beforeEach(() => {
  api.getHomeSummary.mockResolvedValue(summaryWith({ bugReport: { rewardAvailable: true, amountMinor: 1500 } }));
  api.getFoundingTester.mockResolvedValue({
    serverTime: "2026-12-10T08:00:00.000Z",
    foundingTester: STEPS_TWO_DONE,
    invites: { code: null, link: null, invited: 0, joined: 0, completed: 0 },
  });
});

it("lets the client tap any upgrade tile to inspect that level in the Level card", async () => {
  setUpTester(STEPS_TWO_DONE);
  await renderScreen(<FoundingTesterScreen />);

  expect(await screen.findByText("LEVEL 3 - NOW")).toBeTruthy();

  await fireEvent.press(screen.getByTestId("quest-tile-1"));
  expect(screen.getByText("LEVEL 1 - DONE")).toBeTruthy();
  expect(screen.getByText("Start an order")).toBeTruthy();

  await fireEvent.press(screen.getByTestId("quest-tile-5"));
  expect(screen.getByText("LEVEL 5 - LOCKED")).toBeTruthy();
  expect(screen.getByText("Complete the survey")).toBeTruthy();
});

it("plays tap-to-play lines for Xeno (including 10th-tap COMBO x10), Durian cart and Mt. Apo", async () => {
  setUpTester(STEPS_TWO_DONE);
  await renderScreen(<FoundingTesterScreen />);

  const xeno = await screen.findByTestId("quest-xeno-tap");
  await fireEvent.press(xeno);
  expect(screen.getByTestId("quest-speech-text").props.children).toBe("HELLO! I AM XENO!");

  for (let i = 2; i <= 10; i++) {
    await fireEvent.press(xeno);
  }
  expect(screen.getByTestId("quest-combo-badge")).toBeTruthy();
  expect(screen.getByText("COMBO x10")).toBeTruthy();
  expect(screen.getByTestId("quest-speech-text").props.children).toBe("COMBO! YOU ARE MY BEST FRIEND!");

  await fireEvent.press(screen.getByTestId("quest-hotspot-durian"));
  expect(screen.getByTestId("quest-speech-text").props.children).toBe("DURIAN! SMELLS LIKE DAVAO.");

  await fireEvent.press(screen.getByTestId("quest-hotspot-mt-apo"));
  expect(screen.getByTestId("quest-speech-text").props.children).toBe("MT. APO, HIGHEST IN THE PHILIPPINES!");
});

it("plays Level clear once when GRIDGO confirms a new step, then closes on CONTINUE", async () => {
  setUpTester(STEPS_TWO_DONE);
  useFoundingTester.setState({
    questMemory: { u1: { seenSteps: 1, questCompleteSeen: false, bugBonusSeen: false, friendBonusSeen: false } },
  });
  await renderScreen(<FoundingTesterScreen />);

  expect(await screen.findByTestId("quest-modal-level_clear")).toBeTruthy();
  expect(screen.getByText("CLEAR!")).toBeTruthy();
  expect(screen.getByText("LEVEL 2")).toBeTruthy();
  expect(screen.getByText(/NEW: WIDE-FORMAT PLOTTER/)).toBeTruthy();
  expect(screen.getByText("NEXT LEVEL")).toBeTruthy();
  expect(screen.getAllByText("Track your order")).toHaveLength(2); // the level card behind and the NEXT LEVEL box

  await fireEvent.press(screen.getByTestId("quest-modal-continue"));
  expect(screen.queryByTestId("quest-modal-level_clear")).toBeNull();
  expect(useFoundingTester.getState().questMemory.u1?.seenSteps).toBe(2);
});

it("keeps the delivery scooter upgrade, next step and Continue in the same scrollable dialog", async () => {
  const tracked = {
    ...STEPS_TWO_DONE,
    completedCount: 3,
    missions: { ...STEPS_TWO_DONE.missions, tracked: true },
  };
  setUpTester(tracked);
  api.getFoundingTester.mockResolvedValue({
    serverTime: "2026-12-10T08:00:00.000Z",
    foundingTester: tracked,
    invites: { code: null, link: null, invited: 0, joined: 0, completed: 0 },
  });
  useFoundingTester.setState({ questMemory: { u1: { seenSteps: 2 } } });
  await renderScreen(<FoundingTesterScreen />);

  const dialog = within(await screen.findByTestId("quest-level-scroll"));
  const badge = within(dialog.getByTestId("quest-upgrade-badge"));
  expect(badge.getByText("NEW: DELIVERY SCOOTER")).toBeTruthy();
  expect(dialog.getByLabelText("3 of 5 stars")).toBeTruthy();
  expect(dialog.getByText("Receive your order")).toBeTruthy();
  await fireEvent.press(dialog.getByRole("button", { name: "CONTINUE" }));
  expect(screen.queryByTestId("quest-level-scroll")).toBeNull();
  expect(useFoundingTester.getState().questMemory.u1?.seenSteps).toBe(3);
});

it("shows Quest complete after step 5 and spends the moment once its stars have popped", async () => {
  setUpTester(EARNED);
  api.getFoundingTester.mockResolvedValue({
    serverTime: "2026-12-10T08:00:00.000Z",
    foundingTester: EARNED,
    invites: { code: null, link: null, invited: 0, joined: 0, completed: 0 },
  });
  // Home first saw all five ticks while the award was still paused.
  const paused = { ...EARNED, awardedAt: null, label: null, reward: null, rewardStatus: "paused" };
  useFoundingTester.getState().observe("u1", foundingTesterView({ foundingTester: paused }));
  expect(useFoundingTester.getState().questMemory.u1?.questCompleteSeen).toBe(false);
  await renderScreen(<FoundingTesterScreen />);

  expect(await screen.findByTestId("quest-complete-banner")).toBeTruthy();
  expect(screen.getByText("QUEST COMPLETE!")).toBeTruthy();
  expect(screen.getByTestId("quest-xeno-crown")).toBeTruthy();
  expect(screen.getByTestId("quest-complete-stars")).toBeTruthy();
  expect(screen.queryByTestId("quest-hud")).toBeNull();
  expect(screen.queryByTestId("quest-modal-quest_complete")).toBeNull();

  await waitFor(() => expect(useFoundingTester.getState().questMemory.u1?.questCompleteSeen).toBe(true), { timeout: 4000 });
});

it("opens and closes the ? help modal", async () => {
  setUpTester(STEPS_TWO_DONE);
  await renderScreen(<FoundingTesterScreen />);

  await fireEvent.press(await screen.findByTestId("quest-help-button"));
  expect(screen.getByTestId("quest-help-modal")).toBeTruthy();
  const help = within(screen.getByTestId("quest-help-modal-scroll"));
  expect(help.getByText("HOW IT WORKS")).toBeTruthy();
  expect(help.getByRole("button", { name: "GOT IT" })).toBeTruthy();

  await fireEvent.press(screen.getByTestId("quest-help-close"));
  expect(screen.queryByTestId("quest-help-modal")).toBeNull();
});

it("plays Bug squashed and Friend joined once each when newly earned", async () => {
  setUpTester(STEPS_TWO_DONE);
  useFoundingTester.setState({
    questMemory: { u1: { seenSteps: 2, questCompleteSeen: false, bugBonusSeen: false, friendBonusSeen: false } },
  });
  api.getHomeSummary.mockResolvedValue(summaryWith({ bugReport: { rewardAvailable: false, amountMinor: 1500 } }));
  api.getFoundingTester.mockResolvedValue({
    serverTime: "2026-12-10T08:00:00.000Z",
    foundingTester: STEPS_TWO_DONE,
    invites: { code: "ABC", link: "https://gridgo.example/i/ABC", invited: 1, joined: 1, completed: 0 },
  });

  await renderScreen(<FoundingTesterScreen />);

  expect(await screen.findByTestId("quest-modal-bug_squashed")).toBeTruthy();
  const bonus = within(screen.getByTestId("quest-modal-bug_squashed-scroll"));
  expect(bonus.getByText("BUG SQUASHED!")).toBeTruthy();
  expect(bonus.getByRole("button", { name: "NICE" })).toBeTruthy();
  await fireEvent.press(screen.getByTestId("quest-modal-continue"));

  expect(await screen.findByTestId("quest-modal-friend_joined")).toBeTruthy();
  const friend = within(screen.getByTestId("quest-modal-friend_joined-scroll"));
  expect(friend.getByText("FRIEND JOINED!")).toBeTruthy();
  expect(friend.getByRole("button", { name: "YAY" })).toBeTruthy();
  await fireEvent.press(screen.getByTestId("quest-modal-continue"));

  expect(screen.queryByTestId("quest-modal-friend_joined")).toBeNull();
});

it("leaves a missing bug report unknown until the first confirmed answer", async () => {
  setUpTester(STEPS_TWO_DONE);
  api.getHomeSummary.mockResolvedValue(summaryWith({ bugReport: null }));
  await renderScreen(<FoundingTesterScreen />);
  await waitFor(() => expect(useFoundingTester.getState().questMemory.u1?.seenSteps).toBe(2));
  expect(useFoundingTester.getState().questMemory.u1?.bugBonusSeen).toBeUndefined();
  expect(screen.queryByTestId("quest-bonus-trophy")).toBeNull();
});
