/** Walk through one print, then save the priorities used to match a shop.
 * Alerts follow tracking. Only jobs that need delivery ask for an address.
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
    id: "scheduling",
    title: "Your first print",
    body: "On Home, tap + then “Start a new print”. Print documents now or schedule for later.",
  },
  {
    kind: "feature",
    id: "quality",
    title: "Check your artwork",
    body: "Upload your file. If the shop sends a proof, approve it or ask for changes before printing.",
  },
  {
    kind: "feature",
    id: "escrow",
    title: "Pay through GRIDGO",
    body: "Paying by QR? Upload your receipt for review. Check payment status and refund options in Orders.",
  },
  {
    kind: "feature",
    id: "tracking",
    title: "Follow your prints",
    body: "Track your job in Orders. Follow your rider without sharing your location.",
  },
  {
    kind: "notifications",
    id: "notifications",
    title: "Get order updates",
    body: "Get alerts for proofs, payments and delivery. Private details stay in the app.",
  },
  {
    kind: "ranking",
    id: "ranking",
    title: "What matters most?",
    body: "Tap your top choice first, then the rest. We’ll use this order to find your printer.",
  },
] as const;
