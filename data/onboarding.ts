/**
 * Client onboarding, in the order a new client meets it (gridgo-client#159).
 *
 * Features first, so nothing is asked of a client before they know why:
 * tracking, then the notification ask that tracking makes sense of, then the
 * money, the checks and the hours, and last the one answer GRIDGO needs from
 * them — their ranking, which every match is decided on. The order tutorial
 * (`lib/tour.ts`) takes over on Home once this is done.
 *
 * Nothing here asks where the client is. Tracking is something they watch, and
 * a drop-off is asked for on the delivery step of a job, where it means
 * something. Keep it that way: an address field here is the drop-off this
 * order was built to remove.
 *
 * The shared artwork follows the same steps in components/onboarding/PrintStory.
 */

export type OnboardingFeatureStep = {
  kind: "feature";
  id: "tracking" | "escrow" | "quality" | "scheduling";
  title: string;
  body: string;
};

/** The one permission onboarding asks for, and only from a tap. */
export type OnboardingNotificationsStep = {
  kind: "notifications";
  id: "notifications";
  title: string;
  body: string;
};

/** The client's usual order of quality, speed, cost and distance. */
export type OnboardingRankingStep = {
  kind: "ranking";
  id: "ranking";
  title: string;
  body: string;
};

export type OnboardingStep =
  | OnboardingFeatureStep
  | OnboardingNotificationsStep
  | OnboardingRankingStep;

export type OnboardingStepId = OnboardingStep["id"];

export const onboardingSteps: readonly OnboardingStep[] = [
  {
    kind: "feature",
    id: "tracking",
    title: "Follow your prints",
    body: "I’m Xeno! Track your rider on the map without sharing your location.",
  },
  {
    kind: "notifications",
    id: "notifications",
    title: "Get order updates",
    body: "I can alert you about proofs, payments and delivery. Private details stay in the app.",
  },
  {
    kind: "feature",
    id: "escrow",
    title: "Pay through GRIDGO",
    body: "GRIDGO holds your QR payment until the job is done. You can request a refund in Orders.",
  },
  {
    kind: "feature",
    id: "quality",
    title: "Check before printing",
    body: "We check your file. When a proof is ready, review it and approve it or ask for changes.",
  },
  {
    kind: "feature",
    id: "scheduling",
    title: "Pick your date",
    body: "Tell us when you need your prints. We’ll look for a shop that can meet your deadline.",
  },
  {
    kind: "ranking",
    id: "ranking",
    title: "What matters most?",
    body: "Tap all four in order or drag to rank. Your top choice guides the match.",
  },
] as const;
