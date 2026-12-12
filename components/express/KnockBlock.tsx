import { Clock, Hand } from "lucide-react-native";
import type { ReactNode } from "react";
import { ActivityIndicator, Text, View } from "react-native";

import { Pressable } from "@/components/Pressable";
import { useThemeColors } from "@/hooks/useTheme";
import { useServerNow } from "@/hooks/useVoucherClock";
import type { ExpressShop } from "@/lib/api";
import {
  KNOCK_EXPIRED_BODY,
  knockName,
  knockOrderEnded,
  knockAgainLine,
  knockButtonLine,
  knockButtonSubline,
  knockDeclinedTitle,
  knockedTitle,
  knockExpiredTitle,
  knockJobLine,
  knockOffer,
  knockView,
  knockWaitingLine,
  knockWaitShare,
  type KnockView,
} from "@/lib/knock";
import { liveGeneration } from "@/lib/live";
import { useRecentOrderSnapshot } from "@/lib/recentOrders";
import { useExpressKnock, knockRecords } from "@/store/expressKnock";
import { useNotifications } from "@/store/notifications";

/**
 * Where this card's Knock stands, or null when the card offers none: an older
 * server, Knock switched off, a shop that cannot be knocked, or one GRIDGO
 * refused on this very read of the map (`hiddenOn`).
 */
export function useKnockView(card: ExpressShop, printersRead: unknown): KnockView | null {
  const record = useExpressKnock((state) => knockRecords(state)[card.supplierId] ?? null);
  const hidden = useExpressKnock((state) => state.hiddenOn[card.supplierId] === printersRead && printersRead !== undefined);
  const opened = useExpressKnock((state) => state.opened);
  const offer = knockOffer(card);
  // Minutes on the card: a second's tick only while a counter is running.
  const ticking = record?.knock?.status === "waiting" || offer?.status === "waiting" || record?.nextKnockAt != null || offer?.nextKnockAt != null;
  const now = useServerNow(ticking ? 1000 : 60_000);
  // A yes whose order is over (F2): read from the orders list and the inbox
  // this phone already holds, never a new request.
  const orderId = record?.knock ? (record.knock.orderId ?? null) : (offer?.orderId ?? null);
  const order = useRecentOrderSnapshot((state) =>
    orderId && state.owner === liveGeneration() ? (state.orders?.find((row) => row.id === orderId) ?? null) : null,
  );
  const inboxCancelled = useNotifications((state) =>
    orderId ? state.items.some((item) => item.orderId === orderId && item.orderState === "cancelled") : false,
  );
  if (hidden && record?.knock?.status !== "waiting") return null;
  if (!offer && !record) return null;
  const ended = orderId && knockOrderEnded(order, inboxCancelled, now) ? { [orderId]: true as const } : undefined;
  return knockView(offer, record, now, opened, ended);
}

/**
 * The knock part of a closed shop's card (CEO screens 1 and 2): the yellow
 * Knock above Order the regular way; once knocked, the waiting box, when it
 * may knock again and Try another shop; after an answer, the answer with Try
 * another shop and Order the regular way, or with Knock once GRIDGO would take
 * another (QA N1). `regular` is the card's own Order
 * the regular way (or its wait line), drawn where the screen puts it.
 */
export function KnockBlock({
  card,
  view,
  regular,
  onTryAnother,
  printersRead,
}: {
  card: ExpressShop;
  view: KnockView;
  /** The printer read this card came from: a refusal hides Knock on it only. */
  printersRead: unknown;
  regular: ReactNode;
  onTryAnother: () => void;
}) {
  const colors = useThemeColors();
  const record = useExpressKnock((state) => knockRecords(state)[card.supplierId] ?? null);
  const offer = knockOffer(card);
  const now = useServerNow(view.kind === "waiting" || view.kind === "soon" || view.kind === "declined" || view.kind === "expired" ? 1000 : 60_000);
  const limits = {
    nextKnockAt: record?.nextKnockAt ?? offer?.nextKnockAt ?? null,
    knocksLeftToday: record?.knocksLeftToday ?? offer?.knocksLeftToday ?? null,
  };
  const again = knockAgainLine(card, limits, now);
  const tryAnother = (
    <Pressable onPress={onTryAnother} accessibilityRole="button" className="gg-btn-secondary">
      <Text className="text-button text-text-primary">Try another shop</Text>
    </Pressable>
  );
  const knockButton = <KnockButton card={card} printersRead={printersRead} />;
  const againRow = again ? <InfoRow icon={<Clock size={16} color={colors.textSecondary} strokeWidth={2.25} aria-hidden />} line={again} /> : null;

  if (view.kind === "waiting") {
    const waiting = knockWaitingLine(view.knock, now);
    const share = knockWaitShare(view.knock, now);
    const title = knockedTitle(card);
    const job = knockJobLine(view.knock);
    return (
      <View className="gap-3">
        <View
          className="gap-1 rounded-card border-2 border-action-yellow bg-action-yellow-wash px-3 py-3"
          accessible
          accessibilityLabel={[title, job, waiting].filter(Boolean).join(". ")}
          testID="knock-waiting"
        >
          <View className="flex-row items-center gap-2">
            <Hand size={18} color={colors.textPrimary} strokeWidth={2.25} aria-hidden />
            <Text className="min-w-0 flex-1 text-body-lg font-bold text-text-primary">{title}</Text>
            <WaitDots share={share} />
          </View>
          <Text className="text-body text-text-secondary">{job}</Text>
          {waiting ? <Text className="text-caption text-text-muted">{waiting}</Text> : null}
        </View>
        {againRow}
        {tryAnother}
      </View>
    );
  }

  if (view.kind === "declined" || view.kind === "expired" || view.kind === "accepted") {
    const title =
      view.kind === "declined" ? knockDeclinedTitle(card) : view.kind === "expired" ? knockExpiredTitle(card) : `${knockName(card).start} can take it`;
    // A yes this phone saw arrive opens by itself; one only the card carries waits for a tap.
    const opening = view.kind === "accepted" && !view.fromCard;
    const body = view.kind === "expired" ? KNOCK_EXPIRED_BODY : opening ? "Opening your request…" : null;
    return (
      <View className="gap-3">
        <View
          className="flex-row items-start gap-2 rounded-field bg-surface-variant px-3 py-2.5"
          accessible
          accessibilityLabel={[title, body].filter(Boolean).join(". ")}
          accessibilityLiveRegion="polite"
          testID={`knock-${view.kind}`}
        >
          {opening ? (
            <ActivityIndicator size="small" color={colors.textSecondary} />
          ) : (
            <Hand size={16} color={colors.textSecondary} strokeWidth={2.25} style={{ marginTop: 2 }} aria-hidden />
          )}
          <View className="min-w-0 flex-1">
            <Text className="text-body font-bold text-text-primary">{title}</Text>
            {body ? <Text className="text-body text-text-secondary">{body}</Text> : null}
          </View>
        </View>
        {view.kind === "accepted" ? (
          view.fromCard ? <OpenRequest orderId={view.orderId} /> : null
        ) : (
          view.knockAgain ? (
            // GRIDGO would take another knock now (QA N1): the answer stays, with Knock under it.
            <>
              {knockButton}
              {regular}
            </>
          ) : (
            <>
              {againRow}
              {tryAnother}
              {regular}
            </>
          )
        )}
      </View>
    );
  }

  if (view.kind === "soon" || view.kind === "limit") {
    return (
      <View className="gap-3">
        {againRow}
        {regular}
      </View>
    );
  }

  // Ready: the yellow Knock, then the regular way.
  return (
    <View className="gap-3">
      {knockButton}
      {regular}
    </View>
  );
}

/** The yellow Knock, with the line a failed knock left above it. */
function KnockButton({ card, printersRead }: { card: ExpressShop; printersRead: unknown }) {
  const colors = useThemeColors();
  const sending = useExpressKnock((state) => state.sending === card.supplierId);
  const disabled = useExpressKnock((state) => state.sending != null);
  const error = useExpressKnock((state) => state.errors[card.supplierId] ?? null);
  return (
    <>
      {error ? (
        <Text className="text-body text-error" accessibilityRole="alert" testID="knock-error">
          {error.line}
        </Text>
      ) : null}
      <Pressable
        onPress={() => void useExpressKnock.getState().knock(card, printersRead)}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel={`${knockButtonLine(card)}. ${knockButtonSubline(card)}`}
        accessibilityState={{ disabled, busy: sending }}
        className={disabled ? "min-h-14 flex-row items-center justify-center gap-3 rounded-field bg-action-yellow px-4 py-2 opacity-60" : "min-h-14 flex-row items-center justify-center gap-3 rounded-field bg-action-yellow px-4 py-2"}
      >
        {sending ? (
          <ActivityIndicator size="small" color={colors.actionYellowOn} />
        ) : (
          <Hand size={20} color={colors.actionYellowOn} strokeWidth={2.25} aria-hidden />
        )}
        <View className="min-w-0 flex-shrink items-center">
          <Text className="text-center text-button text-action-yellow-on">{sending ? "Knocking…" : knockButtonLine(card)}</Text>
          <Text className="text-center text-caption text-action-yellow-on-muted">{knockButtonSubline(card)}</Text>
        </View>
      </Pressable>
    </>
  );
}

/**
 * A refusal that took Knock off this card ("This shop can't be knocked right
 * now…"), said where the button was until the map is read again.
 */
export function KnockRefusal({ supplierId, printersRead }: { supplierId: string; printersRead: unknown }) {
  const line = useExpressKnock((state) =>
    state.hiddenOn[supplierId] === printersRead && printersRead !== undefined ? (state.refusals[supplierId] ?? null) : null,
  );
  if (!line) return null;
  return (
    <Text className="text-body text-text-secondary" accessibilityRole="alert" testID="knock-refusal">
      {line}
    </Text>
  );
}

function InfoRow({ icon, line }: { icon: ReactNode; line: string }) {
  return (
    <View className="flex-row items-center gap-2 rounded-field bg-surface-variant px-3 py-2.5" accessible accessibilityLabel={line}>
      {icon}
      <Text className="min-w-0 flex-1 text-body text-text-primary">{line}</Text>
    </View>
  );
}

/** Three dots for the wait: the first lit at once, the next two as the wait passes its thirds. Never the only sign. */
function WaitDots({ share }: { share: number }) {
  return (
    <View className="flex-row items-center gap-1" aria-hidden importantForAccessibility="no-hide-descendants">
      {[0, 1, 2].map((dot) => (
        <View key={dot} className={share >= dot / 3 ? "h-2 w-2 rounded-pill bg-action-yellow" : "h-2 w-2 rounded-pill bg-outline"} />
      ))}
    </View>
  );
}

/**
 * A yes the map's card carries: the request is one tap away, never opened by
 * itself. The map opens it (`useKnockAnswers`), so this card needs no router.
 */
function OpenRequest({ orderId }: { orderId: string }) {
  return (
    <Pressable onPress={() => useExpressKnock.getState().requestOpen(orderId)} accessibilityRole="button" className="gg-btn-primary">
      <Text className="text-button text-action-yellow-on">Open your request</Text>
    </Pressable>
  );
}
