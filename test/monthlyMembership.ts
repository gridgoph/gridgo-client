import { membership } from "@/test/membershipFixtures";

export const monthlyTerms = { rateBps: 1000, maxOrdersPerMonth: 4 };
export const monthly = {
  ...monthlyTerms, available: true, validUntil: "2027-03-31T16:00:00Z", used: 1, left: 3,
};
export const monthlyEntry = membership({ logoFileId: null, perk: monthly });
