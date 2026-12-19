import { screen } from "@testing-library/react-native";
import { Dimensions, PixelRatio } from "react-native";

import MemberCardScreen from "@/app/my-orgs/card";
import * as api from "@/lib/membershipsApi";
import { useMemberships } from "@/store/memberships";
import { useSession } from "@/store/session";
import { membership } from "@/test/membershipFixtures";
import { monthly, monthlyEntry } from "@/test/monthlyMembership";
import { renderScreen } from "@/test/renderScreen";

jest.mock("expo-router", () => {
  const { useEffect } = jest.requireActual("react");
  return { useFocusEffect: (effect: () => void) => useEffect(effect, [effect]) };
});
jest.mock("@/lib/membershipsApi");

const serverTime = "2027-01-01T10:00:00Z";
const issue = jest.mocked(api.issueMemberCard);
const list = jest.mocked(api.listMemberships);

const classes = (node: { props?: { className?: string } } | null | undefined) =>
  (node?.props?.className ?? "").split(" ");

function setupCard(entry: api.Membership, fontScale: 1 | 2) {
  jest.spyOn(PixelRatio, "getFontScale").mockReturnValue(fontScale);
  jest.spyOn(Dimensions, "get").mockReturnValue({
    width: 320,
    height: 844,
    scale: 2,
    fontScale,
  });
  list.mockResolvedValue({ memberships: [entry], matches: [], serverTime });
  issue.mockResolvedValue({
    serverTime,
    card: {
      ...entry,
      name: "Test Member",
      membershipId: entry.id,
      token: "a".repeat(43),
      expiresAt: "2027-01-01T10:01:00Z",
    },
  });
}

beforeEach(() => {
  jest.useFakeTimers();
  useSession.setState({ user: { id: "member", accountType: "individual", role: "client" } as never });
  useMemberships.getState().reset();
  issue.mockReset();
  list.mockReset();
});

afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

describe.each([1, 2] as const)("at %dx font scale on 320 dp", (fontScale) => {
  it("shows the monthly cap and remaining uses when 3 of 4 remain", async () => {
    setupCard(monthlyEntry, fontScale);
    await renderScreen(<MemberCardScreen />);

    const badge = await screen.findByText("10% OFF");
    const uses = screen.getByText("3 of 4 left this month");
    expect(badge.props.allowFontScaling).not.toBe(false);
    expect(uses.props.allowFontScaling).not.toBe(false);
    expect(classes(badge.parent)).toContain("bg-action-yellow");
    expect(classes(screen.getByTestId("member-card-perk"))).toContain("flex-wrap");
    expect(classes(uses)).toContain("shrink");
    expect(classes(screen.getByTestId("member-card-header"))).toContain("flex-wrap");
    // Member name gets its own block so the perk badge never squeezes it at 2x text.
    const nameBlock = screen.getByText("Test Member").parent;
    expect(nameBlock).not.toBe(screen.getByTestId("member-card-perk").parent?.parent);
    expect(classes(nameBlock)).not.toContain("flex-row");
  });

  it("shows 0 left this month when every monthly use is spent", async () => {
    const spent = membership({
      logoFileId: null,
      perk: { ...monthly, used: 4, left: 0, available: false },
    });
    setupCard(spent, fontScale);
    await renderScreen(<MemberCardScreen />);

    const uses = await screen.findByText("0 of 4 left this month");
    const badge = screen.getByText("10% OFF");
    expect(uses.props.allowFontScaling).not.toBe(false);
    expect(classes(badge.parent)).not.toContain("bg-action-yellow");
    expect(classes(badge.parent)).toContain("border-member-muted");
    expect(classes(screen.getByTestId("member-card-perk"))).toContain("flex-wrap");
  });
});

it("still shows 0 left this month if the API keeps available true at zero remaining", async () => {
  const spentAvailable = membership({
    logoFileId: null,
    perk: { ...monthly, used: 4, left: 0, available: true },
  });
  setupCard(spentAvailable, 1);
  await renderScreen(<MemberCardScreen />);

  const uses = await screen.findByText("0 of 4 left this month");
  const badge = screen.getByText("10% OFF");
  expect(uses).toBeTruthy();
  expect(classes(badge.parent)).not.toContain("bg-action-yellow");
});

it("keeps legacy term perks unchanged with no monthly cap or unlimited claim", async () => {
  const legacy = membership({ logoFileId: null });
  setupCard(legacy, 1);
  await renderScreen(<MemberCardScreen />);

  expect(await screen.findByText("Up to ₱10.00 off")).toBeTruthy();
  expect(screen.queryByText(/left this month|unlimited/i)).toBeNull();
});

it("shows no perk row when there is no perk", async () => {
  setupCard(membership({ logoFileId: null, perk: null }), 1);
  await renderScreen(<MemberCardScreen />);
  expect(await screen.findByText("Test Member")).toBeTruthy();
  expect(screen.queryByTestId("member-card-perk")).toBeNull();
  expect(screen.queryByText(/left this month|unlimited/i)).toBeNull();
});

// Review of gridgo-client#691, N1: My orgs states the count while a perk is paused; the card said nothing.
it.each([1, 2] as const)("says a paused monthly perk is paused and keeps its uses left, at %dx", async (fontScale) => {
  setupCard(membership({ logoFileId: null, perk: { ...monthly, available: false } }), fontScale);
  await renderScreen(<MemberCardScreen />);

  const uses = await screen.findByText("Paused · 3 of 4 left this month");
  const badge = screen.getByText("10% OFF");
  // Not a call to action while it is paused: outlined, never yellow.
  expect(classes(badge.parent)).not.toContain("bg-action-yellow");
  expect(classes(badge.parent)).toContain("border-member-muted");
  expect(classes(uses)).toContain("shrink");
  expect(uses.props.allowFontScaling).not.toBe(false);
});

it("keeps a paused legacy term perk off the card, as before", async () => {
  setupCard(membership({ logoFileId: null, perk: { ...membership().perk!, available: false } as never }), 1);
  await renderScreen(<MemberCardScreen />);
  expect(await screen.findByText("Test Member")).toBeTruthy();
  expect(screen.queryByTestId("member-card-perk")).toBeNull();
});
