import { fireEvent, screen } from "@testing-library/react-native";

import PartnershipScreen from "@/app/organization/partnership";
import { PARTNERSHIP } from "@/test/organizationMembers";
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
    setParams: (params: Record<string, string>) => { mockParams.current = { ...mockParams.current, ...params }; },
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
  mockParams.current = {};
  signInOfficer();
});

it("shows GRIDGO's perk as read only and up to, results, records and benefits", async () => {
  await renderScreen(<PartnershipScreen />);
  expect(await screen.findByText("Up to ₱20.00 off an order")).toBeOnTheScreen();
  expect(screen.getByText("Set by GRIDGO")).toBeOnTheScreen();
  expect(screen.getByLabelText("Members who ordered: 18")).toBeOnTheScreen();
  expect(screen.getByLabelText("Members saved: ₱540.00")).toBeOnTheScreen();
  expect(screen.getByText("Sample Week")).toBeOnTheScreen();
  expect(screen.getByLabelText("Download pack for Sample Week")).toBeOnTheScreen();
  // Nothing complete to list yet: its own screen says what is ready.
  expect(screen.queryByLabelText("Download pack for Sports Day")).toBeNull();
  expect(screen.getByText(/not a tax document/)).toBeOnTheScreen();
  expect(screen.getByText("Partner badge on your organization")).toBeOnTheScreen();
  expect(screen.getByText("Hand over to a new officer")).toBeOnTheScreen();
});

it("never says the word fee", async () => {
  await renderScreen(<PartnershipScreen />);
  await screen.findByText("Up to ₱20.00 off an order");
  expect(screen.queryByText(/fee/i)).toBeNull();
});

it("is kind when there is no perk and no event", async () => {
  api.getPartnership.mockResolvedValue({ ...PARTNERSHIP, perk: null, events: [] });
  await renderScreen(<PartnershipScreen />);
  expect(await screen.findByText("No perk right now")).toBeOnTheScreen();
  expect(screen.getByText("No events yet")).toBeOnTheScreen();
});

it("says it could not load", async () => {
  api.getPartnership.mockRejectedValue(new Error("offline"));
  await renderScreen(<PartnershipScreen />);
  expect(await screen.findByText("Partnership not loaded")).toBeOnTheScreen();
});

it("draws the live perk and pending logo but keeps the tiers gated", async () => {
  api.getPartnership.mockResolvedValue({
    ...PARTNERSHIP, version: 3, logoFileId: null,
    logoReview: { status: "pending", fileId: "pending", submittedAt: "2026-12-14T00:00:00Z" },
    perk: { rateBps: 1000, maxOrdersPerMonth: 4, endsAt: "2027-03-31T16:00:00Z" },
    perkStatus: { live: true, endsAt: "2027-03-31T16:00:00Z" },
    printingDiscount: { enabled: false, officialReceiptsReleased: false, status: "starting_soon",
      tiers: [{ fromMinor: 0, rateBps: 1000 }, { fromMinor: 500000, rateBps: 1200 }] },
  });
  const view = await renderScreen(<PartnershipScreen />);
  expect(await screen.findByText("10% off printing")).toBeTruthy();
  expect(screen.getByText("Live")).toBeTruthy();
  expect(screen.getByText("31 Mar 2027")).toBeTruthy();
  expect(screen.getByText("Below ₱5,000")).toBeTruthy();
  expect(screen.getByText("Starts soon")).toBeTruthy();
  expect(screen.queryByText(/fee|budget/i)).toBeNull();
  expect(screen.queryByText("Waiting for GRIDGO review")).toBeNull();
  await fireEvent.press(screen.getByRole("tab", { name: "Manage" }));
  await view.rerender(<PartnershipScreen />);
  expect(screen.getByText("Waiting for GRIDGO review")).toBeTruthy();
});

it("shows an inactive end date without promoting a monthly perk", async () => {
  api.getPartnership.mockResolvedValue({ ...PARTNERSHIP, perk: null,
    perkStatus: { live: false, endsAt: "2027-03-31T16:00:00Z" } });
  await renderScreen(<PartnershipScreen />);
  expect(await screen.findByText("Inactive")).toBeTruthy();
  expect(screen.getByText("31 Mar 2027")).toBeTruthy();
  expect(screen.queryByText(/% off/)).toBeNull();
});

it("uses the whole price range and keeps events and handover within reach", async () => {
  api.getPartnership.mockResolvedValue({
    ...PARTNERSHIP, version: 3, logoReview: null, perk: null, perkStatus: { live: false, endsAt: null },
    printingDiscount: { enabled: true, officialReceiptsReleased: true, status: "live", tiers: [
      { fromMinor: 0, rateBps: 1000 }, { fromMinor: 500000, rateBps: 1200 }, { fromMinor: 1000000, rateBps: 1500 },
    ] },
  });
  const view = await renderScreen(<PartnershipScreen />);
  expect(await screen.findByText("₱5,000 – ₱9,999.99")).toBeTruthy();
  expect(screen.getByText("₱10,000 and up")).toBeTruthy();
  expect(screen.getByText("Up to 12%")).toBeTruthy();
  expect(screen.getByRole("tab", { name: "Perks", selected: true })).toBeTruthy();
  expect(screen.queryByText("Sample Week")).toBeNull();
  await fireEvent.press(screen.getByRole("tab", { name: "Activity" }));
  await view.rerender(<PartnershipScreen />);
  expect(screen.getByLabelText("Members saved: ₱540.00")).toBeTruthy();
  expect(screen.getByLabelText("Download pack for Sample Week")).toBeOnTheScreen();
  expect(screen.getByText(/not a tax document/)).toBeOnTheScreen();
  expect(screen.queryByText("Upload logo")).toBeNull();
  await fireEvent.press(screen.getByLabelText("All events"));
  expect(mockPush).toHaveBeenCalledWith("/organization/events");
  await fireEvent.press(screen.getByRole("tab", { name: "Manage" }));
  await view.rerender(<PartnershipScreen />);
  expect(screen.getByText("Upload logo")).toBeTruthy();
  await fireEvent.press(screen.getByText("Hand over to a new officer"));
  expect(mockPush).toHaveBeenCalledWith("/officer-handover");
});

it("opens a logo decision at the review and leaves a path back to benefits", async () => {
  mockParams.current = { section: "manage" };
  api.getPartnership.mockResolvedValue({ ...PARTNERSHIP, version: 3,
    logoReview: { status: "rejected", fileId: "pending", submittedAt: "2026-12-14T00:00:00Z", reason: "Too small to read." },
  });
  const view = await renderScreen(<PartnershipScreen />);
  expect(await screen.findByText("Too small to read.")).toBeTruthy();
  expect(screen.getByRole("tab", { name: "Manage", selected: true })).toBeTruthy();
  await fireEvent.press(screen.getByRole("tab", { name: "Perks" }));
  await view.rerender(<PartnershipScreen />);
  expect(screen.queryByText("Too small to read.")).toBeNull();
  expect(screen.getByText("Set by GRIDGO")).toBeTruthy();
  expect(screen.getByText("Partner badge on your organization")).toBeTruthy();
});
