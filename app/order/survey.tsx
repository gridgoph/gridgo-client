import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { CircleCheck, TriangleAlert } from "lucide-react-native";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Text, View } from "react-native";
import { useOrderIssueStatus } from "@/hooks/useOrderIssueStatus";
import { useFontScale } from "@/hooks/useFontScale";
import { PrintSticker } from "@/components/PrintSticker";
import { Pressable } from "@/components/Pressable";

import { OrderDocumentState } from "@/components/OrderDocumentState";
import { EmptyState } from "@/components/EmptyState";
import { ErrorState } from "@/components/ErrorState";
import { FormScreen } from "@/components/FormScreen";
import { TextField } from "@/components/form/TextField";
import { PrimaryButton } from "@/components/PrimaryButton";
import { SecondaryButton } from "@/components/SecondaryButton";
import { SkeletonBlock, SkeletonLine } from "@/components/Skeleton";
import { StarRating } from "@/components/StarRating";
import {
  ChoicePicker,
  PriceScale,
  QuestionMark,
  RecommendScale,
  RewardMeter,
  SurveyExtra,
  TagPicker,
} from "@/components/survey/SurveyControls";
import { VoucherTicket } from "@/components/VoucherTicket";
import { useThemeColors } from "@/hooks/useTheme";
import { useVoucherDeadline } from "@/hooks/useVoucherClock";
import * as api from "@/lib/api";
import { formatPhp } from "@/lib/api";
import { orderTotalMinor } from "@/lib/orderState";
import {
  DIRECT_SHOP_QUESTION,
  EMPTY_SURVEY_DRAFT,
  NOT_WORTH_IT,
  ORDER_AGAIN_QUESTION,
  PRICE_WORTH_QUESTION,
  REPORT_PROBLEM_BODY,
  REPORT_PROBLEM_LABEL,
  REPORT_PROBLEM_TITLE,
  SURVEY_NOTE_MAX,
  rewardOffer,
  canSend,
  directShopLabel,
  directShopOptionsFor,
  easeTagsFor,
  expectedPriceProblem,
  fulfillmentQuestion,
  fulfillmentTagsFor,
  missingLine,
  noRewardLine,
  offersNotWorthIt,
  openUntilLine,
  orderAgainLabel,
  orderAgainOptionsFor,
  priceWorthLabel,
  priceWorthTagsFor,
  recommendWord,
  requiredAnswered,
  surveyThanks,
  surveyView,
  toggleChoice,
  toggleTag,
  toggleWorthTag,
  type SurveyDraft,
} from "@/lib/survey";
import { VOUCHERS_ROUTE, exactTime } from "@/lib/vouchers";
import { surveyRewardAmount } from "@/lib/promotions";
import { usePromotions } from "@/store/promotions";
import { useOrderShare } from "@/store/orderShare";
import { useSurvey } from "@/store/survey";
import { useSession } from "@/store/session";

/**
 * The post-order survey (report 81CA4493; gridgo-api `docs/SURVEY_API.md`).
 *
 * Keep the three numbered questions together. Optional answers are grouped
 * under their topic. Open any group with an existing draft on return.
 *
 * Answers are kept per order for as long as the app is open (`useSurvey`), so
 * leaving to check something and coming back finds them as they were. There
 * is no partial save on GRIDGO and no editing afterwards: "Send" is final,
 * and the screen becomes the thank-you — with the voucher and its code when
 * one came with it, and the way to report a problem when a low star score
 * arrived while the issue window is still open. The survey itself never
 * reports anything or asks for a refund.
 */
export default function OrderSurveyScreen() {
  const { orderId, from } = useLocalSearchParams<{ orderId?: string; from?: string }>();
  const owner = useSession((s) => s.user?.id);
  if (typeof orderId !== "string" || !orderId.trim()) {
    return <OrderDocumentState title="Choose an order" body="Open a received order to answer its survey." />;
  }
  return <SurveyForm key={JSON.stringify([owner, orderId])} orderId={orderId} owner={owner} from={from} />;
}

function SurveyForm({ orderId, owner, from }: { orderId: string; owner?: string; from?: string }) {
  const router = useRouter();
  const colors = useThemeColors();
  const largeText = useFontScale() > 1.35;

  const survey = useSurvey((state) => state.surveys[orderId]);
  const status = useSurvey((state) => state.status[orderId]);
  const options = useSurvey((state) => state.options);
  const draft = useSurvey((state) => state.drafts[orderId]) ?? EMPTY_SURVEY_DRAFT;
  const busy = useSurvey((state) => state.busy[orderId] ?? null);
  const error = useSurvey((state) => state.errors[orderId] ?? null);
  const load = useSurvey((state) => state.load);
  const setDraft = useSurvey((state) => state.setDraft);
  // Today's reward amount; Super Admin can change it (gridgo-api#315).
  const rewardMinor = usePromotions((state) => surveyRewardAmount(state.data));
  const submit = useSurvey((state) => state.submit);
  const dismiss = useSurvey((state) => state.dismiss);
  const requestReport = useSurvey((state) => state.requestReport);
  const now = useVoucherDeadline(survey?.expiresAt);
  const issueCheck = useOrderIssueStatus(survey?.reportProblem ? orderId : null);

  // The order's name and total: context only, so a failed read costs nothing.
  const [order, setOrder] = useState<api.Order | null>(null);
  useEffect(() => {
    if (!orderId) return;
    let live = true;
    api
      .getOrder(orderId)
      .then((value) => {
        if (live && value.id === orderId && (!owner || value.clientId === owner)) setOrder(value);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [orderId, owner]);

  // Re-read on every visit: the low-score shortcut and the reward preview are
  // GRIDGO's to decide each time, and a survey can close while away.
  // While on top: a share card due after a send is only shown here, never
  // over wherever the client went while GRIDGO was answering.
  const onScreenRef = useRef(false);
  const sendAttempt = useRef(0);
  useFocusEffect(
    useCallback(() => {
      onScreenRef.current = true;
      if (orderId) void load(orderId);
      return () => {
        onScreenRef.current = false;
        sendAttempt.current++;
        useOrderShare.getState().release(orderId);
      };
    }, [orderId, load]),
  );

  /*
    A sent survey is when GRIDGO may offer the share card (gridgo-client#341).
    Other moments wait while it is decided, so the Founding Tester celebration
    a survey can earn never lands on top of it; the card is pushed over the
    thank-you, which is where closing it returns to.
  */
  const current = () => onScreenRef.current && useSession.getState().user?.id === owner;
  const send = async () => {
    if (!current() || useSurvey.getState().busy[orderId]) return;
    const share = useOrderShare.getState();
    const attempt = ++sendAttempt.current;
    share.holdForSurvey(orderId);
    let deferUntilBlur = false;
    try {
      if (!(await submit(orderId)) || attempt !== sendAttempt.current || !current()) return;
      // The issue window is time-sensitive. Keep the thank-you clear of
      // prompts when help is needed. Manual sharing stays on the order.
      const sent = useSurvey.getState().surveys[orderId];
      if (sent?.needsFollowUp || sent?.reportProblem) {
        deferUntilBlur = true;
        return;
      }
      const prepared = await share.prepare(orderId);
      // The client left the thank-you while GRIDGO answered: the moment passed.
      if (attempt !== sendAttempt.current || !current() || prepared?.orderId !== orderId) return;
      if (useOrderShare.getState().presenting) return;
      if (prepared?.available && prepared.card.showAfterSurvey) {
        share.setPresenting({ orderId, presentation: "after_survey" });
        router.push({ pathname: "/order/share", params: { orderId, presentation: "after_survey" } });
      }
    } finally {
      if (!deferUntilBlur && attempt === sendAttempt.current && current()) share.release(orderId);
    }
  };

  const leave = () => {
    if (router.canGoBack()) {
      // Not back to this order's screen: its next visit is a later one, so a
      // card put off here may come back there.
      if (from !== "order") useOrderShare.getState().dropPutOff(orderId);
      router.back();
    } else router.replace({ pathname: "/order/[id]", params: { id: orderId } });
  };
  const skip = async () => {
    if (!current() || useSurvey.getState().busy[orderId]) return;
    const attempt = ++sendAttempt.current;
    if (await dismiss(orderId) && current() && attempt === sendAttempt.current) leave();
  };
  const reportProblem = () => {
    if (!current()) return;
    requestReport(orderId);
    // Opened from the order: the issue form is one step back. Opened from a
    // notification: the order replaces the survey, with its form open.
    if (from === "order" && router.canGoBack()) router.back();
    else router.replace({ pathname: "/order/[id]", params: { id: orderId, full: "1" } });
  };

  const view = surveyView(survey?.orderId === orderId ? survey : null, now);
  const update = (patch: Partial<SurveyDraft>) => setDraft(orderId, patch);

  if (status === "unavailable") {
    return <OrderDocumentState title="Survey unavailable" body="Open one of your orders to check for a survey." />;
  }

  if (survey === undefined) {
    return (
      <FormScreen>
        <View className="gg-page gap-4 pb-8 pt-4">
          {status === "error" ? (
            <ErrorState
              label="Survey not loaded"
              body="GRIDGO could not load this survey. Check your connection and try again."
              onRetry={() => void load(orderId)}
            />
          ) : (
            <View className="gap-4" accessibilityLabel="Loading the survey">
              <SkeletonLine width="w-3/4" height="h-8" />
              <SkeletonLine width="w-1/2" height="h-5" />
              <SkeletonBlock className="h-64 w-full rounded-card" />
            </View>
          )}
        </View>
      </FormScreen>
    );
  }

  if (!view) {
    return (
      <FormScreen>
        <View className="gg-page pb-8 pt-4">
          <EmptyState
            title={survey ? "This survey has closed" : "No survey for this order"}
            body={
              survey
                ? `It was open until ${exactTime(survey.expiresAt)}. Surveys stay open for 7 days after an order is handed over.`
                : "A short survey opens once an order has been delivered to you or collected."
            }
            actionLabel="Back to your order"
            onAction={leave}
          />
        </View>
      </FormScreen>
    );
  }

  /* ------------------------------------------------------------ Thank you */

  if (view.kind === "sent") {
    const thanks = surveyThanks(view.survey);
    const reward = thanks.rewardIssued ? view.survey.reward : null;
    const report = view.survey.reportProblem;
    const reported = issueCheck.status === "reported";
    return (
      <FormScreen
        key="thanks"
        footer={
          <View className="gap-3 border-t border-outline bg-surface px-4 pb-2 pt-3">
            {report ? <SecondaryButton label="Done" onPress={leave} /> : <PrimaryButton label="Done" onPress={leave} />}
          </View>
        }
      >
        <View className="gg-page gap-4 pb-8 pt-4">
          <View className="flex-row items-center gap-3" accessible accessibilityRole="header">
            <CircleCheck size={28} color={colors.success} strokeWidth={1.75} aria-hidden />
            <Text className="min-w-0 flex-1 text-h2 text-text-primary">{thanks.title}</Text>
          </View>
          {report ? (
            <View className={reported ? "gg-card gap-3" : "gg-card gap-3 border-warning"} testID="survey-report">
              <View className="flex-row items-start gap-3">
                {reported ? <PrintSticker name="clock" size={24} /> : <TriangleAlert size={20} color={colors.warning} strokeWidth={2} aria-hidden />}
                <View className="flex-1 gap-1">
                  <Text className="text-body-lg font-medium text-text-primary">{reported ? "Report under review" : REPORT_PROBLEM_TITLE}</Text>
                  {!reported ? <Text className="text-body text-text-secondary">{REPORT_PROBLEM_BODY}</Text> : null}
                </View>
              </View>
              <PrimaryButton
                label={reported ? "View your report" : issueCheck.status === "clear" ? report.label || REPORT_PROBLEM_LABEL : "Check order"}
                disabled={issueCheck.status === "checking"}
                onPress={reportProblem}
              />
            </View>
          ) : null}

          <Text className="text-body text-text-secondary">{thanks.body}</Text>

          {reward ? (
            <View className="gap-3">
              <VoucherTicket voucher={reward} />
              <SecondaryButton label="See your vouchers" onPress={() => router.push(VOUCHERS_ROUTE)} />
            </View>
          ) : null}
        </View>
      </FormScreen>
    );
  }

  /* ------------------------------------------------------------ The form */

  const kind = view.survey.fulfillmentKind;
  const question = fulfillmentQuestion(kind);
  const answered = requiredAnswered(draft);
  const ready = canSend(draft);
  const priceProblem = expectedPriceProblem(draft.expectedPrice);
  const missing = missingLine(draft, kind);
  const reward = rewardOffer(view.survey, rewardMinor);
  const priceCount = [draft.expectedPrice.trim(), draft.directShopComparison, draft.priceWorthTags.length, draft.orderAgainAtPrice].filter(Boolean).length;
  const detailCount = [draft.qualityStars, draft.recommendScore != null, draft.improvementNote.trim()].filter(Boolean).length;
  const noReward = noRewardLine(view.survey);
  const total = order ? orderTotalMinor(order) : null;
  const skipped = view.kind === "skipped";

  return (
    <FormScreen
      footer={
        <View testID="survey-footer" className="gap-2 border-t border-outline bg-surface px-4 py-2">
          {error ? (
            <Text className="text-caption text-error" accessibilityRole="alert">{error}</Text>
          ) : !ready && answered === 3 && priceProblem ? (
            <Text className="text-caption text-error" accessibilityRole="alert">Check Price feedback</Text>
          ) : <RewardMeter answered={answered} />}
          <View className="flex-row items-center gap-3">
            <Pressable
              onPress={skipped ? leave : () => void skip()}
              disabled={busy != null}
              accessibilityRole="button"
              accessibilityLabel={skipped ? "Not now" : "Skip this survey"}
              accessibilityState={{ disabled: busy != null, busy: busy === "dismissing" }}
              className="gg-touch max-w-[40%] items-center justify-center px-2"
              style={({ pressed }) => (pressed ? { opacity: 0.6 } : busy ? { opacity: 0.38 } : undefined)}
            >
              <Text className="text-center text-button text-text-secondary">
                {skipped ? "Not now" : busy === "dismissing" ? "Skipping…" : "Skip"}
              </Text>
            </Pressable>
            <PrimaryButton
              className="flex-1"
              label={busy === "submitting" ? "Sending…" : largeText ? "Send" : "Send answers"}
              accessibilityLabel={busy === "submitting" ? "Sending answers" : "Send answers"}
              accessibilityHint={!ready ? missing ?? priceProblem ?? undefined : "Submits your answers. You can’t edit them later."}
              onPress={() => void send()}
              disabled={!ready || busy != null}
            />
          </View>
        </View>
      }
    >
      <View className="gg-page gap-4 pb-6 pt-2">
        <View className="gap-1.5">
          <Text className="text-h3 text-text-primary" accessibilityRole="header">
            {order?.title || "Your order"}
          </Text>
          <Text className="text-caption text-text-secondary">{openUntilLine(view.survey)}</Text>
          {reward ? (
            <View className="flex-row items-start gap-2 pt-1">
              <PrintSticker name="gift" size={22} />
              <Text className="min-w-0 flex-1 text-caption text-text-secondary">{reward}</Text>
            </View>
          ) : null}
          {noReward ? <Text className="text-caption text-text-secondary">{noReward}</Text> : null}
        </View>

        {/* The three that count, on one board. */}
        <View className="gg-card-flush">
          <Question number={1} answered={draft.fulfillmentStars > 0} title={question.title}>
            <StarRating
              label={question.title}
              value={draft.fulfillmentStars}
              onChange={(stars) => update({ fulfillmentStars: stars })}
            />
            {draft.fulfillmentStars > 0 ? (
              <TagGroup
                label={kind === "pickup" ? "Pickup details" : "Delivery details"}
                group={question.title}
                tags={fulfillmentTagsFor(options, kind)}
                selected={draft.fulfillmentTags}
                onToggle={(code) => update({ fulfillmentTags: toggleTag(draft.fulfillmentTags, code) })}
              />
            ) : null}
          </Question>

          <Question number={2} answered={draft.easeStars > 0} title="How easy was ordering in the app?" divided>
            <StarRating
              label="How easy was ordering"
              value={draft.easeStars}
              onChange={(stars) => update({ easeStars: stars })}
            />
            {draft.easeStars > 0 ? (
              <TagGroup
                label="Ordering details"
                group="Ordering"
                tags={easeTagsFor(options)}
                selected={draft.easeTags}
                onToggle={(code) => update({ easeTags: toggleTag(draft.easeTags, code) })}
              />
            ) : null}
          </Question>

          <Question number={3} answered={draft.priceFeeling > 0} title="How did the price feel?" divided>
            {total != null ? (
              <Text className="text-body font-medium text-text-secondary">Order total · {formatPhp(total)}</Text>
            ) : null}
            <PriceScale value={draft.priceFeeling} onChange={(value) => update({ priceFeeling: value })} />
          </Question>
        </View>

        <View className="gap-2">
          <Text className="text-caption font-medium text-text-secondary">Optional feedback</Text>
          <View className="gg-card-flush">
            <View className="px-4 py-1">
              <SurveyExtra label="Price feedback" count={priceCount}>
                <View className="gap-2 pb-4 pt-2">
                  <Text className="text-body-lg font-medium text-text-primary">What price would have felt right?</Text>
                  <TextField
                    value={draft.expectedPrice}
                    onChangeText={(text) => update({ expectedPrice: text })}
                    placeholder="₱ amount"
                    keyboardType="decimal-pad"
                    accessibilityLabel="What price would have felt right, in pesos, optional"
                    maxLength={14}
                  />
                  {priceProblem ? <Text className="text-caption text-error">{priceProblem}</Text> : null}
                </View>
                <Question title={DIRECT_SHOP_QUESTION} inset={false} divided>
                  <ChoicePicker
                    choices={directShopOptionsFor(options)}
                    value={draft.directShopComparison}
                    onChange={(code) => update({ directShopComparison: toggleChoice(draft.directShopComparison, code) })}
                    group="Compared with a print shop:"
                    labelFor={directShopLabel}
                  />
                </Question>
                <Question title={PRICE_WORTH_QUESTION} inset={false} divided>
                  <Text className="text-caption text-text-muted">Pick any.</Text>
                  <TagPicker
                    tags={priceWorthTagsFor(options, kind)}
                    selected={draft.priceWorthTags}
                    onToggle={(code) => update({ priceWorthTags: toggleWorthTag(draft.priceWorthTags, code) })}
                    group="Worth it for"
                    labelFor={priceWorthLabel}
                  />
                  {offersNotWorthIt(options) ? (
                    // The opposite answer, set apart: choosing it clears the reasons above.
                    <View className="gap-2 pt-1">
                      <Text className="text-caption text-text-muted">or</Text>
                      <TagPicker
                        tags={[NOT_WORTH_IT]}
                        selected={draft.priceWorthTags}
                        onToggle={(code) => update({ priceWorthTags: toggleWorthTag(draft.priceWorthTags, code) })}
                        group="Price"
                        labelFor={priceWorthLabel}
                      />
                    </View>
                  ) : null}
                </Question>
                <Question title={ORDER_AGAIN_QUESTION} inset={false} divided>
                  <ChoicePicker
                    choices={orderAgainOptionsFor(options)}
                    value={draft.orderAgainAtPrice}
                    onChange={(code) => update({ orderAgainAtPrice: toggleChoice(draft.orderAgainAtPrice, code) })}
                    group="Order again at this price:"
                    labelFor={orderAgainLabel}
                    layout="row"
                  />
                </Question>
              </SurveyExtra>
            </View>
            <View className="border-t border-outline-subtle px-4 py-1">
              <SurveyExtra label="Print quality and comments" count={detailCount}>
                <Question title="How was the print quality?" inset={false}>
                  <StarRating
                    label="Print quality"
                    value={draft.qualityStars}
                    onChange={(stars) => update({ qualityStars: stars === draft.qualityStars ? 0 : stars })}
                  />
                </Question>
                <Question title="How likely are you to recommend GRIDGO to a friend?" inset={false} divided>
                  <RecommendScale
                    value={draft.recommendScore}
                    onChange={(score) => update({ recommendScore: score === draft.recommendScore ? null : score })}
                  />
                  <Text aria-hidden className={draft.recommendScore == null ? "text-body text-text-muted" : "text-body text-text-primary"}>
                    {draft.recommendScore == null ? "Not answered" : recommendWord(draft.recommendScore)}
                  </Text>
                </Question>
                <Question title="One thing GRIDGO could do better" inset={false} divided>
                  <TextField
                    value={draft.improvementNote}
                    onChangeText={(text) => update({ improvementNote: text })}
                    placeholder="Your suggestion"
                    multiline
                    maxLength={SURVEY_NOTE_MAX}
                    accessibilityLabel="One thing GRIDGO could do better, optional"
                  />
                </Question>
              </SurveyExtra>
            </View>
          </View>
          {missing ? <Text className="text-caption text-text-secondary">{missing}</Text> : null}
        </View>
      </View>
    </FormScreen>
  );
}

/** One question on a board: its number when it counts, its words, its control. */
function Question({
  number,
  answered = false,
  title,
  divided,
  inset = true,
  children,
}: {
  number?: number;
  answered?: boolean;
  title: string;
  divided?: boolean;
  inset?: boolean;
  children: ReactNode;
}) {
  return (
    <View className={`gap-2 py-3 ${inset ? "px-4" : ""} ${divided ? "border-t border-outline-subtle" : ""}`}>
      <View className="flex-row items-center gap-3">
        {number ? <QuestionMark number={number} answered={answered} /> : null}
        <Text className="flex-1 text-body-lg font-medium text-text-primary">{title}</Text>
      </View>
      {children}
    </View>
  );
}

/** The optional tags under a star answer. */
function TagGroup({
  label,
  group,
  tags,
  selected,
  onToggle,
}: {
  label: string;
  group: string;
  tags: readonly string[];
  selected: readonly string[];
  onToggle: (code: string) => void;
}) {
  return (
    <SurveyExtra label={`${label} · Optional`} count={selected.length}>
      <TagPicker tags={tags} selected={selected} onToggle={onToggle} group={group} />
    </SurveyExtra>
  );
}
