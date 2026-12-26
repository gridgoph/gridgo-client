/** One print from idea to door, then the priorities used to match a shop.
 * The first page asks what to print; the pages after it carry that answer.
 * Only jobs that need delivery ask for an address, so nothing here does.
 */
type Copy = { title: string; body: string };

/** The one question. Its answer stays on the phone and can be skipped. */
export type OnboardingPickStep = Copy & { kind: "pick"; id: "pick" };

export type OnboardingFeatureStep = Copy & { kind: "feature"; id: "check" | "pay" | "ride" };

/** The one permission onboarding asks for, and only from a tap. */
export type OnboardingNotificationsStep = Copy & { kind: "notifications"; id: "notifications" };

/** The client's usual order of quality, speed, cost and distance. */
export type OnboardingRankingStep = Copy & { kind: "ranking"; id: "ranking" };

/** What both answers add up to, and the way into the first print. Opens once a ranking is saved. */
export type OnboardingResultStep = Copy & { kind: "result"; id: "result" };

export type OnboardingStep =
  | OnboardingPickStep
  | OnboardingFeatureStep
  | OnboardingNotificationsStep
  | OnboardingRankingStep
  | OnboardingResultStep;

export type OnboardingStepId = OnboardingStep["id"];

export const onboardingSteps: readonly OnboardingStep[] = [
  {
    kind: "pick",
    id: "pick",
    title: "What do you want to print first?",
    body: "",
  },
  {
    kind: "feature",
    id: "check",
    title: "Check it before it prints",
    body: "Send your file. If the shop sends a proof, approve it or ask for changes.",
  },
  {
    kind: "feature",
    id: "pay",
    title: "Pay through GRIDGO",
    body: "Paying by QR? Upload your receipt and follow its review in Orders.",
  },
  {
    kind: "feature",
    id: "ride",
    title: "Follow your print",
    body: "Watch your rider on the map without sharing your location.",
  },
  {
    kind: "notifications",
    id: "notifications",
    title: "Get order updates",
    body: "Hear about proofs, payments and delivery. Private details stay in the app.",
  },
  {
    kind: "ranking",
    id: "ranking",
    title: "What matters most?",
    body: "Tap your top choice first, then the rest. We’ll use this order to find your printer.",
  },
  {
    kind: "result",
    id: "result",
    title: "Your first print",
    body: "Change this order any time in Account.",
  },
] as const;
