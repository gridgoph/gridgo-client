import { usePreventRemove } from "expo-router/react-navigation";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { memo, useCallback, useEffect, useRef, useState } from "react";
import { Text, useWindowDimensions, View } from "react-native";

import { ConfirmDialog } from "@/components/ConfirmDialog";
import { FormScreen } from "@/components/FormScreen";
import { OrderDocumentState } from "@/components/OrderDocumentState";
import { PrimaryButton } from "@/components/PrimaryButton";
import { PrintSticker } from "@/components/PrintSticker";
import { SecondaryButton } from "@/components/SecondaryButton";
import { SkeletonLine } from "@/components/Skeleton";
import { StarRating } from "@/components/StarRating";
import { TextField } from "@/components/form/TextField";
import * as api from "@/lib/api";
import { userFacingError } from "@/lib/copy";
import {
  COMMENT_MAX,
  NO_SCORES,
  RATED_FACTORS,
  REVIEW_VISIBILITY,
  canRate,
  factorBlurb,
  factorLabel,
  firstUnrated,
  isAlreadyRated,
  isComplete,
  ratingErrorMessage,
  starWord,
  toRequest,
  type RatedFactor,
  type RatingScores,
} from "@/lib/rating";
import { useSession } from "@/store/session";

/** One review per order. A link from a receipt can outlive the review action. */
export default function RateOrderScreen() {
  const { orderId } = useLocalSearchParams<{ orderId?: string }>();
  const owner = useSession((state) => state.user?.id);
  if (typeof orderId !== "string" || !orderId.trim()) {
    return <OrderDocumentState illustration="certificate" title="Choose an order" body="Open a finished order to rate it." />;
  }
  return <OrderRating key={JSON.stringify([owner, orderId])} orderId={orderId} owner={owner} />;
}

function OrderRating({ orderId, owner }: { orderId: string; owner?: string }) {
  const router = useRouter();
  const { width, fontScale } = useWindowDimensions();
  const stackButtons = width / fontScale < 258;
  const [order, setOrder] = useState<api.Order | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [scores, setScores] = useState<RatingScores>(NO_SCORES);
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const navigated = useRef(false);
  const sequence = useRef(0);
  const sending = useRef(false);

  const load = useCallback(async () => {
    const read = ++sequence.current;
    setLoadError(null);
    setOrder(null);
    try {
      const result = await api.getOrder(orderId);
      if (read !== sequence.current) return;
      if (result.id !== orderId || (owner && result.clientId !== owner)) {
        setLoadError("Open one of your orders to leave a rating.");
        return;
      }
      setOrder(result);
    } catch (caught) {
      if (read === sequence.current) {
        setLoadError(userFacingError(caught, "Check your connection and try again."));
      }
    }
  }, [orderId, owner]);

  useFocusEffect(useCallback(() => {
    void load();
    return () => { sequence.current++; };
  }, [load]));

  const ready = isComplete(scores);
  const missing = firstUnrated(scores);
  const eligible = canRate(order);
  const unsaved = eligible && Boolean(comment.trim()) && !busy && !leaving;
  usePreventRemove(unsaved, () => setConfirmDiscard(true));

  // Wait until React Navigation has observed the guard being released. Dispatching
  // a back action before that commit can reopen the discard dialog after saving.
  useEffect(() => {
    if (!leaving || navigated.current) return;
    navigated.current = true;
    if (router.canGoBack()) router.back();
    else router.replace({ pathname: "/order/[id]", params: { id: orderId } });
  }, [leaving, orderId, router]);

  const choose = useCallback((factor: RatedFactor, score: number) => {
    setScores((current) => ({ ...current, [factor]: score }));
    setError(null);
  }, []);

  const send = async () => {
    if (!ready || !eligible || leaving || sending.current || useSession.getState().user?.id !== owner) return;
    const read = sequence.current;
    sending.current = true;
    setBusy(true);
    setError(null);
    try {
      await api.rateOrder(orderId, toRequest(scores, comment));
      if (read === sequence.current) setLeaving(true);
    } catch (caught) {
      if (read !== sequence.current) return;
      if (isAlreadyRated(caught)) {
        setOrder((current) => current ? { ...current, rated: true } : null);
      } else {
        setError(ratingErrorMessage(caught));
      }
    } finally {
      sending.current = false;
      setBusy(false);
    }
  };

  if (loadError) {
    return <OrderDocumentState title="Couldn’t check this order" body={loadError} onRetry={() => void load()} />;
  }
  if (!order) {
    return (
      <FormScreen>
        <View className="gg-page gap-5 pt-4" accessible accessibilityLabel="Checking order">
          <SkeletonLine width="w-3/4" height="h-7" />
          {RATED_FACTORS.map((factor) => <SkeletonLine key={factor} width="w-full" height="h-16" />)}
        </View>
      </FormScreen>
    );
  }
  if (!eligible) {
    return (
      <OrderDocumentState
        orderId={order.id}
        illustration="certificate"
        title={order.rated ? "Already rated" : "Rating unavailable"}
        body={order.rated ? "We already have your review for this order." : "Open the order to check its progress and available actions."}
      />
    );
  }

  return (
    <FormScreen
      footer={
        <View testID="rate-footer" className="gap-2 bg-surface px-4 pb-2 pt-2">
          {error ? <Text accessibilityRole="alert" className="text-body text-error">{error}</Text> : null}
          {missing && !busy ? (
            <Text accessibilityLiveRegion="polite" className="text-center text-caption text-text-secondary">
              {RATED_FACTORS.filter((factor) => scores[factor]).length} of 3 · Rate {factorLabel(missing).toLowerCase()} next
            </Text>
          ) : null}
          <View className={stackButtons ? "flex-col-reverse gap-2" : "flex-row gap-3"}>
            <SecondaryButton
              label="Not now"
              className={stackButtons ? "" : "grow"}
              onPress={() => unsaved ? setConfirmDiscard(true) : setLeaving(true)}
              disabled={busy}
            />
            <PrimaryButton
              label={busy ? "Sending…" : "Send rating"}
              className={stackButtons ? "" : "grow"}
              onPress={() => void send()}
              disabled={!ready || busy || leaving}
              busy={busy}
            />
          </View>
        </View>
      }
      overlay={
        <ConfirmDialog
          visible={confirmDiscard}
          question="Discard your review?"
          body="Your stars and comment will be lost. You can rate the order later."
          confirmLabel="Discard"
          cancelLabel="Keep writing"
          tone="destructive"
          onConfirm={() => { setConfirmDiscard(false); setLeaving(true); }}
          onCancel={() => setConfirmDiscard(false)}
        />
      }
    >
      <View className="gg-page gap-4 pb-6 pt-2">
        <View className="gap-1">
          <View className="flex-row items-center gap-3">
            <PrintSticker name="certificate" size={42} />
            <Text accessibilityRole="header" className="min-w-0 flex-1 text-h3 text-text-primary">{order.title}</Text>
          </View>
          <Text className="text-caption text-text-secondary">{REVIEW_VISIBILITY}</Text>
        </View>

        <View className="gg-card-flush px-4">
          {RATED_FACTORS.map((factor) => (
            <Question key={factor} factor={factor} score={scores[factor]} disabled={busy} choose={choose} />
          ))}
        </View>

        <View className="gap-2">
          <Text className="text-body font-medium text-text-primary">Comment (optional)</Text>
          <TextField
            value={comment}
            onChangeText={setComment}
            maxLength={COMMENT_MAX}
            placeholder="What stood out?"
            editable={!busy}
            multiline
            multilineMinHeight={74}
            accessibilityLabel="Comment (optional)"
          />
          <Text className="text-caption text-text-secondary">Your feedback helps GRIDGO improve future matches.</Text>
        </View>
      </View>
    </FormScreen>
  );
}

// Typing a comment should not redraw fifteen SVGs on every keystroke.
const Question = memo(function Question({ factor, score, disabled, choose }: {
  factor: RatedFactor;
  score: number;
  disabled: boolean;
  choose: (factor: RatedFactor, value: number) => void;
}) {
  return (
    <View className={factor === "quality" ? "gap-0.5 py-2" : "gap-0.5 border-t border-outline-subtle py-2"}>
      <View className="flex-row flex-wrap items-baseline justify-between gap-x-2">
        <Text className="text-body-lg font-medium text-text-primary">{factorLabel(factor)}</Text>
        {score ? <Text className="text-caption text-rating-ink">{starWord(score)}</Text> : null}
      </View>
      <Text className="text-caption text-text-secondary">{factorBlurb(factor)}</Text>
      <StarRating
        label={factorLabel(factor)}
        value={score}
        disabled={disabled}
        showValue={false}
        onChange={(value) => choose(factor, value)}
      />
    </View>
  );
});
