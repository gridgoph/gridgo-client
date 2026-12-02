import type { TesterProgramState } from "@/lib/api";
import { cancelLegacyTesterReminders, useTesterProgram } from "@/store/testerProgram";

jest.mock("@/lib/api", () => {
  const actual = jest.requireActual("@/lib/api");
  return {
    ...actual,
    getTesterProgram: jest.fn(),
    testerCheckIn: jest.fn(),
    reportTesterFeedback: jest.fn(),
  };
});

const mockNotifications = {
  getAllScheduledNotificationsAsync: jest.fn(),
  cancelScheduledNotificationAsync: jest.fn(),
  getPresentedNotificationsAsync: jest.fn(),
  dismissNotificationAsync: jest.fn(),
  getPermissionsAsync: jest.fn(),
  scheduleNotificationAsync: jest.fn(),
};

jest.mock("@/store/push", () => ({ getNotificationsNative: () => mockNotifications }));

// eslint-disable-next-line @typescript-eslint/no-require-imports
const api = require("@/lib/api");

const enrolled = (overrides: object = {}): TesterProgramState => ({
  enrolled: true,
  app: "client",
  day: 4,
  streak: 3,
  checkedInToday: false,
  runComplete: false,
  stopped: false,
  manilaDate: "2026-11-07",
  nudge: null,
  ...overrides,
});

beforeEach(() => {
  jest.clearAllMocks();
  useTesterProgram.getState().reset();
  useTesterProgram.setState({ held: null });
  mockNotifications.getAllScheduledNotificationsAsync.mockResolvedValue([]);
  mockNotifications.getPresentedNotificationsAsync.mockResolvedValue([]);
  mockNotifications.getPermissionsAsync.mockResolvedValue({ granted: true });
  api.reportTesterFeedback.mockResolvedValue(undefined);
});

it("checks in quietly on open for an enrolled tester whose day is not yet in", async () => {
  api.getTesterProgram.mockResolvedValue(enrolled());
  api.testerCheckIn.mockResolvedValue(enrolled({ checkedInToday: true }));

  await useTesterProgram.getState().load("u1");

  expect(api.testerCheckIn).toHaveBeenCalledWith(expect.any(String), "open");
  expect(useTesterProgram.getState().program).toMatchObject({ checkedInToday: true });
});

it("never schedules a Day N of 14 reminder, whatever GRIDGO answers", async () => {
  api.getTesterProgram.mockResolvedValue(enrolled());
  api.testerCheckIn.mockResolvedValue(enrolled({ checkedInToday: true }));
  await useTesterProgram.getState().load("u1");
  api.getTesterProgram.mockResolvedValue(enrolled({ checkedInToday: true }));
  await useTesterProgram.getState().load("u1");
  await new Promise((resolve) => setTimeout(resolve, 0));

  expect(mockNotifications.scheduleNotificationAsync).not.toHaveBeenCalled();
  expect(mockNotifications.getPermissionsAsync).not.toHaveBeenCalled();
  expect(useTesterProgram.getState()).not.toHaveProperty("checkIn");
});

it("asks nothing more of an account that is not enrolled", async () => {
  api.getTesterProgram.mockResolvedValue({ enrolled: false });
  await useTesterProgram.getState().load("u1");
  expect(api.testerCheckIn).not.toHaveBeenCalled();
  expect(useTesterProgram.getState().program).toEqual({ enrolled: false });
});

it("reads a 404 on the open check-in as the run being over", async () => {
  api.getTesterProgram.mockResolvedValue(enrolled());
  api.testerCheckIn.mockRejectedValue(new api.ApiError(404, { error: "not_enrolled" }));
  await useTesterProgram.getState().load("u1");
  expect(useTesterProgram.getState().program).toEqual({ enrolled: false });
});

it("keeps the read when the open check-in fails for any other reason", async () => {
  api.getTesterProgram.mockResolvedValue(enrolled());
  api.testerCheckIn.mockRejectedValue(new Error("offline"));
  await useTesterProgram.getState().load("u1");
  expect(useTesterProgram.getState().program).toMatchObject({ enrolled: true, checkedInToday: false });
});

it("stays silent when the read fails", async () => {
  api.getTesterProgram.mockRejectedValue(new Error("offline"));
  await expect(useTesterProgram.getState().load("u1")).resolves.toBeUndefined();
  expect(useTesterProgram.getState().program).toBeNull();
});

it("never writes one account's answer after another signs in", async () => {
  let answer: (value: TesterProgramState) => void = () => undefined;
  api.getTesterProgram.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
  const first = useTesterProgram.getState().load("u1");
  useTesterProgram.getState().reset();
  answer(enrolled({ checkedInToday: true }));
  await first;
  expect(useTesterProgram.getState()).toMatchObject({ owner: null, program: null });
});

it("reports a shown card, then holds it closed once dismissed", () => {
  useTesterProgram.setState({ owner: "u1" });
  useTesterProgram.getState().feedbackShown("streak_3", 1_000);
  expect(useTesterProgram.getState().held).toEqual({ userId: "u1", trigger: "streak_3", shownAt: 1_000, closed: false });
  expect(api.reportTesterFeedback).toHaveBeenCalledWith("shown", "streak_3");

  useTesterProgram.getState().feedbackDismissed();
  expect(useTesterProgram.getState().held).toMatchObject({ closed: true });
  expect(api.reportTesterFeedback).toHaveBeenCalledWith("dismissed", "streak_3");
});

describe("reminders an older build scheduled", () => {
  it("are cancelled at launch, and nothing else is touched", async () => {
    mockNotifications.getAllScheduledNotificationsAsync.mockResolvedValue([
      { identifier: "gridgo-tester-evening-2026-12-03" },
      { identifier: "gridgo-tester-morning-2026-12-04" },
      { identifier: "something-else" },
    ]);
    mockNotifications.getPresentedNotificationsAsync.mockResolvedValue([
      { request: { identifier: "gridgo-tester-evening-2026-12-01" } },
      { request: { identifier: "order-update" } },
    ]);

    await cancelLegacyTesterReminders();

    expect(mockNotifications.cancelScheduledNotificationAsync.mock.calls).toEqual([
      ["gridgo-tester-evening-2026-12-03"],
      ["gridgo-tester-morning-2026-12-04"],
    ]);
    expect(mockNotifications.dismissNotificationAsync.mock.calls).toEqual([["gridgo-tester-evening-2026-12-01"]]);
    expect(mockNotifications.scheduleNotificationAsync).not.toHaveBeenCalled();
    expect(mockNotifications.getPermissionsAsync).not.toHaveBeenCalled();
  });

  it("costs nothing when the scheduler or the tray cannot be read", async () => {
    mockNotifications.getAllScheduledNotificationsAsync.mockRejectedValue(new Error("no scheduler"));
    mockNotifications.getPresentedNotificationsAsync.mockRejectedValue(new Error("no tray"));
    await expect(cancelLegacyTesterReminders()).resolves.toBeUndefined();
  });
});
