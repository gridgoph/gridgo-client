import { screen } from "@testing-library/react-native";

import FoundingTesterScreen from "@/app/founding-tester";
import type { FoundingTester } from "@/lib/api";
import { useFoundingTester } from "@/store/foundingTester";
import { EARNED, STEPS_TWO_DONE, setUpTester, summaryWith } from "@/test/foundingTesterScreen";
import { renderScreen } from "@/test/renderScreen";

/**
 * The Founding User 8-bit quest screen (client#571):
 * street stages 0..5, HUD, level card & button, 5 upgrade tiles,
 * bonus park items (only once earned), rewards & voucher code.
 */

const mockStackScreen = jest.fn((_props: { options?: { headerRight?: () => unknown } }) => null);

jest.mock("expo-router", () => ({
  Stack: { Screen: (props: { options?: { headerRight?: () => unknown } }) => mockStackScreen(props) },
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

function stepsDone(count: number): FoundingTester {
  const keys = ["added", "placed", "tracked", "received", "rated"] as const;
  return {
    eligible: true,
    label: count >= 5 ? "Founding Tester" : null,
    awardedAt: count >= 5 ? "2026-12-10T08:00:00.000Z" : null,
    missions: Object.fromEntries(keys.map((k, idx) => [k, idx < count])) as FoundingTester["missions"],
    completedCount: count,
    rewardStatus: count >= 5 ? "issued" : "pending",
    reward: null,
  };
}

beforeEach(() => {
  api.getHomeSummary.mockResolvedValue(null);
  api.getFoundingTester.mockResolvedValue(null);
  api.listOrders.mockResolvedValue([]);
  api.listOpenSurveys.mockResolvedValue({ surveys: [] });
});

it.each([
  [0, "LEVEL 1 - NOW", "START AN ORDER"],
  [1, "LEVEL 2 - NOW", "OPEN YOUR ORDERS"],
  [2, "LEVEL 3 - NOW", "TRACK MY ORDER"],
  [3, "LEVEL 4 - NOW", "OPEN YOUR ORDERS"],
])("draws stage%i street, HUD, level badge and button for %i confirmed steps", async (done, badge, button) => {
  setUpTester(stepsDone(done));
  api.getHomeSummary.mockResolvedValue(summaryWith({ bugReport: { rewardAvailable: true, amountMinor: 1500 } }));
  await renderScreen(<FoundingTesterScreen />);

  expect(await screen.findByTestId(`quest-stage-${done}`)).toBeTruthy();
  expect(screen.getByText("STAGE 1")).toBeTruthy();
  expect(screen.getByText(`${done}/5`)).toBeTruthy();
  expect(screen.getByText(badge)).toBeTruthy();
  expect(screen.getByText(button)).toBeTruthy();
  expect(screen.getByTestId("quest-xeno-normal")).toBeTruthy();
  expect(screen.queryByTestId("quest-bonus-trophy")).toBeNull();
  expect(screen.queryByTestId("quest-bonus-friend")).toBeNull();
  expect(screen.queryByText(/Founding Tester/i)).toBeNull();
});

it("shows TAKE THE SURVEY on level 5 when a survey is open", async () => {
  setUpTester(stepsDone(4));
  api.listOpenSurveys.mockResolvedValue({
    serverTime: "2026-12-10T08:00:00.000Z",
    surveys: [
      {
        orderId: "ord_1",
        status: "open",
        fulfillmentKind: "delivery",
        openedAt: "2026-12-09T08:00:00.000Z",
        expiresAt: "2026-12-16T08:00:00.000Z",
        dismissedAt: null,
        submittedAt: null,
        answers: null,
        needsFollowUp: false,
        rewardStatus: null,
        reward: null,
        rewardEligible: true,
        nextRewardAt: null,
        reportProblem: null,
      },
    ],
  });
  await renderScreen(<FoundingTesterScreen />);

  expect(await screen.findByTestId("quest-stage-4")).toBeTruthy();
  expect(screen.getByText("LEVEL 5 - NOW")).toBeTruthy();
  expect(await screen.findByText("TAKE THE SURVEY")).toBeTruthy();
});

it("shows the bug reward tag while available and keeps park bonuses hidden until earned", async () => {
  setUpTester(STEPS_TWO_DONE);
  api.getHomeSummary.mockResolvedValue(summaryWith({ bugReport: { rewardAvailable: true, amountMinor: 1500 } }));
  await renderScreen(<FoundingTesterScreen />);
  expect(await screen.findByText("Earn ₱15 · once")).toBeTruthy();
  expect(screen.queryByTestId("quest-bonus-trophy")).toBeNull();
  expect(screen.queryByTestId("quest-bonus-friend")).toBeNull();
});

it("places the gold trophy and friend in the park once GRIDGO confirms both bonuses", async () => {
  setUpTester(STEPS_TWO_DONE);
  api.getHomeSummary.mockResolvedValue(summaryWith({ bugReport: { rewardAvailable: false, amountMinor: 1500 } }));
  api.getFoundingTester.mockResolvedValue({
    serverTime: "2026-12-10T08:00:00.000Z",
    foundingTester: STEPS_TWO_DONE,
    invites: { code: "ABC", link: "https://gridgo.example/i/ABC", invited: 2, joined: 1, completed: 0 },
  });
  await renderScreen(<FoundingTesterScreen />);

  expect(await screen.findByTestId("quest-bonus-trophy")).toBeTruthy();
  expect(await screen.findByTestId("quest-bonus-friend")).toBeTruthy();
  expect(screen.queryByText(/Earn ₱15/)).toBeNull();
});

it("shows stage5, Xeno wearing the crown and both rewards once earned", async () => {
  setUpTester(EARNED);
  useFoundingTester.setState({
    questMemory: { u1: { seenSteps: 5, questCompleteSeen: true, bugBonusSeen: false, friendBonusSeen: false } },
  });
  api.getHomeSummary.mockResolvedValue(
    summaryWith({
      tile: "tester_voucher",
      bugReport: { rewardAvailable: true, amountMinor: 1500 },
      testerVoucher: {
        voucherId: "vch_1",
        kind: "mission",
        valueMinor: 1500,
        code: "A1B2C3D4E5F60718",
        expiresAt: "2026-11-19T08:00:00.000Z",
        secondsRemaining: 1,
        daysLeft: 17,
        redeemable: true,
        reserved: false,
      },
    }),
  );
  await renderScreen(<FoundingTesterScreen />);

  expect(await screen.findByTestId("quest-stage-5")).toBeTruthy();
  expect(screen.getByTestId("quest-xeno-crown")).toBeTruthy();
  expect(await screen.findByText("You're a Founding User")).toBeTruthy();
  expect(screen.getByText("REWARDS UNLOCKED")).toBeTruthy();
  expect(screen.getByText("Founding User label")).toBeTruthy();
  expect(screen.getByText(/^Valid until /)).toBeTruthy();
  expect(screen.getByText("USE MY VOUCHER")).toBeTruthy();
  // Screen G's header carries no bell or theme switch, as the report draws it.
  const options = mockStackScreen.mock.calls.at(-1)?.[0].options;
  expect(options?.headerRight?.()).toBeNull();
  expect(screen.queryByText(/Founding Tester/i)).toBeNull();
});
