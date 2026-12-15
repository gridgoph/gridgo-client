import {
  canShowCard, isMonthly, leftLine, memberPerkLabel, memberPerkNote, myOrgsLine, offerLine, perkPause, usedLine,
} from "@/lib/memberships";
import { opensPartnership, partnershipRowDetail, perksUsedLine } from "@/lib/organizationMembers";
import { membership } from "@/test/membershipFixtures";
import { monthly, monthlyEntry } from "@/test/monthlyMembership";
import { PARTNERSHIP } from "@/test/organizationMembers";

it("requires an active partner membership and a card-capable server", () => {
  expect(canShowCard(monthlyEntry)).toBe(true);
  expect(canShowCard(membership())).toBe(false);
  expect(canShowCard({ ...monthlyEntry, partner: false })).toBe(false);
  expect(canShowCard({ ...monthlyEntry, status: "pending" })).toBe(false);
  expect(canShowCard({ ...monthlyEntry, status: "expired" })).toBe(false);
});

it("uses the membership's reported percentage, period and availability", () => {
  expect(isMonthly({ rateBps: 1000 })).toBe(false);
  expect(isMonthly(membership().perk)).toBe(false);
  expect(offerLine({ ...monthly, available: false })).toBeNull();
  expect(offerLine({ ...monthly, rateBps: 750 })).toBe("7.5% off printing · up to 4 orders a month");
  expect(usedLine(monthly)).toBe("1 of 4 used this month");
  expect(leftLine(monthly)).toBe("3 of 4 left this month");
  expect(perkPause({ ...monthlyEntry, perk: { ...monthly, left: 0 } })).toContain("resets on the 1st");
  expect(myOrgsLine([monthlyEntry, membership()], [])).toBe("2 orgs · 10% off with Sample Guild");
  expect(myOrgsLine([{ ...monthlyEntry, perk: { ...monthly, available: false } }], [])).not.toContain("%");
  expect(perksUsedLine({ perksUsed: 1, perksPerMonth: 4, perksPerTerm: null })).toBe("1 of 4 this month");
  expect(partnershipRowDetail({ ...PARTNERSHIP, perk: { ...monthly, endsAt: monthly.validUntil },
    perkStatus: { live: true, endsAt: monthly.validUntil } })).toContain("10% off");
  expect(opensPartnership("organization_logo.rejected")).toBe(true);
  expect(opensPartnership("organization_logo.approved")).toBe(true);
});

it("labels a monthly quote without pricing it or claiming vouchers can stack", () => {
  const quote = { memberPerkMinor: 350, memberPerk: { ...monthly, label: monthlyEntry.label, amountMinor: 350, useNumber: 2 } };
  expect(memberPerkLabel(quote)).toBe("Sample Guild 10% off");
  expect(memberPerkNote(quote)).toMatch(/3 of 4 left this month.*Vouchers cannot/);
});
