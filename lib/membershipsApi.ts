import { request, type MemberPerkLine } from "@/lib/api";

/**
 * The student side of organization members (gridgo-api
 * `docs/ORGANIZATION_MEMBERS_API.md`). The officer side has its own file.
 * Every amount here is GRIDGO's and is drawn as sent.
 */

export type MembershipStatus = "pending" | "active" | "expired" | "removed";

export type MembershipTerm = { code: string; label: string; endsOn: string };

export type PerkTerms =
  | { amountMinor: number; maxOrdersPerTerm: number; maxOrdersPerMonth?: never; rateBps?: never }
  | { rateBps: number; maxOrdersPerMonth: number; amountMinor?: never; maxOrdersPerTerm?: never };

/** Counters are for this membership's term or Manila month, as reported. */
export type MembershipPerk = PerkTerms & {
  used: number;
  left: number;
  /** The instant it stops, so the last day is the one before it. */
  validUntil: string;
  available: boolean;
  fundedBy?: string;
};

/** The perk a person would get by confirming or joining. */
export type MembershipPerkOffer = PerkTerms & {
  available?: boolean;
  currency?: string;
  fundedBy?: string;
  validUntil: string;
  budgetAvailable?: boolean;
};

export type Membership = {
  id: string;
  /** "Sample Guild member", as GRIDGO writes it. */
  label: string;
  logoFileId?: string | null;
  organizationName: string | null;
  partner: boolean;
  status: MembershipStatus;
  /** `YYYY-MM-DD` or `YYYY-MM`; null until an officer sets it. */
  memberSince: string | null;
  term: MembershipTerm;
  termsCount: number;
  requestedAt: string;
  removedReason?: string | null;
  perk: MembershipPerk | null;
  totalSavedMinor: number;
};

/** An officer's list names this person; nothing is true until they confirm. */
export type MembershipMatch = {
  id: string;
  label: string;
  logoFileId?: string | null;
  organizationName: string | null;
  memberSince: string | null;
  term: MembershipTerm;
  expiresAt: string;
  perk: MembershipPerkOffer | null;
};

export type MembershipList = {
  serverTime: string;
  memberships: Membership[];
  matches: MembershipMatch[];
};

export type MembershipInvite = {
  label: string;
  logoFileId?: string | null;
  organizationName: string | null;
  term: MembershipTerm;
  perk: MembershipPerkOffer | null;
  membershipStatus: MembershipStatus | null;
};

export type MemberCard = Pick<Membership, "label" | "organizationName" | "logoFileId" | "perk" | "status"> & {
  membershipId: string;
  name: string;
};

export function issueMemberCard(id: string) {
  return request<{ serverTime: string; card: MemberCard & { token: string; expiresAt: string } }>(
    `/me/memberships/${encodeURIComponent(id)}/card`,
    { method: "POST", body: "{}" },
  );
}

export function scanMemberCard(token: string) {
  return request<{ card: MemberCard }>("/staff/member-cards/scan", {
    method: "POST", body: JSON.stringify({ token }),
  });
}

export type JoinSource = "qr" | "link";

export type { MemberPerkLine };

export async function listMemberships(): Promise<MembershipList> {
  return request<MembershipList>("/me/memberships");
}

/** Asks GRIDGO to match this account's verified email and mobile. */
export async function matchMemberships(): Promise<MembershipList> {
  return request<MembershipList>("/me/memberships/matches", { method: "POST", body: "{}" });
}

export async function confirmMembershipMatch(id: string): Promise<Membership> {
  const result = await request<{ membership: Membership }>(
    `/me/memberships/matches/${encodeURIComponent(id)}/confirm`,
    { method: "POST", body: "{}" },
  );
  return result.membership;
}

export async function dismissMembershipMatch(id: string): Promise<MembershipList> {
  return request<MembershipList>(`/me/memberships/matches/${encodeURIComponent(id)}/dismiss`, {
    method: "POST",
    body: "{}",
  });
}

/** Reads an invite without joining. Every look-up counts against a limit. */
export async function previewMembershipInvite(token: string): Promise<MembershipInvite> {
  const result = await request<{ invite: MembershipInvite }>("/me/memberships/preview", {
    method: "POST",
    body: JSON.stringify({ token }),
  });
  return result.invite;
}

export async function requestMembership(token: string, source: JoinSource): Promise<Membership> {
  const result = await request<{ membership: Membership }>("/me/memberships", {
    method: "POST",
    body: JSON.stringify({ token, source }),
  });
  return result.membership;
}

/** Cancels a waiting request, or leaves the organization. */
export async function endMembership(id: string): Promise<Membership> {
  const result = await request<{ membership: Membership }>(`/me/memberships/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
  return result.membership;
}
