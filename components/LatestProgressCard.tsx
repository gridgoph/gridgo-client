import { ChevronDown } from "lucide-react-native";
import { useMemo, useState } from "react";
import { Text, View } from "react-native";
import { Pressable } from "@/components/Pressable";
import Animated, { FadeIn } from "react-native-reanimated";

import { QuickActionIcon } from "@/components/QuickActionIcon";
import { OrderStageRail } from "@/components/OrderStageRail";
import { OrderTimeline } from "@/components/OrderTimeline";
import {
  ProgressPhotoSheet,
  WaitingForPhoto,
  photoAlt,
} from "@/components/ProductionProgress";
import { SamplePhoto } from "@/components/SamplePhoto";
import { StatusChip } from "@/components/StatusChip";
import { TextMeasure, type TextWidths } from "@/components/TextMeasure";
import { useProductionPhotoLinks } from "@/hooks/useProductionPhotoLinks";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { useThemeColors } from "@/hooks/useTheme";
import type { Order, ProductionPhoto } from "@/lib/api";
import { packingPhotos, withPackingUpdates } from "@/lib/packingProgress";
import { historyRows } from "@/lib/orderHistory";
import { countLabel, photosByHistoryRow } from "@/lib/orderSections";
import { fulfilmentRailKind, orderStageIndex } from "@/lib/orderStages";
import { collectsAtShop, orderStateMeta, repeatsPaymentCheck, startedBeforePayment } from "@/lib/orderState";
import { fitsBeside } from "@/lib/fitsBeside";
import { paysInFull } from "@/lib/payment";
import { readyEarlyLabel } from "@/lib/readyTime";
import {
  hasPlainHistory,
  progressView,
  WAITING_FOR_PHOTO,
} from "@/lib/productionProgress";
import { formatRelativeTime } from "@/lib/relativeTime";
import { voucherCashBlockedHistory, voucherCashBlockedLine } from "@/lib/voucherCashBlocked";
import { useOrderSections } from "@/store/orderSections";

const NO_PHOTOS: ProductionPhoto[] = [];
const MAKING_STATES = ["production", "supplier_self_qc"];
/** Tailwind `w-20` and `gap-3`: the latest photo and the space before it. */
const PHOTO_WIDTH = 80;
const PHOTO_GAP = 12;
/** StatusChip's icon plus gg-chip gap, horizontal padding and borders. */
const CHIP_INSETS = 13 + 6 + 2 * 12 + 2;

type Props = {
  order: Order;
  /**
   * Who the job is waiting on, when nothing else on the screen already says
   * it. The screen decides: an action zone owns its own instruction.
   */
  note?: string | null;
  onTrack?: () => void;
};

/**
 * The top of an order: the latest thing that happened, and where the job
 * stands (gridgo-client#129).
 *
 * The whole docket is one button. Tapped, it opens the job's history from
 * the request to now, newest first, with each progress photo under the step it
 * was taken in. The history's fold is remembered like the sections below it.
 *
 * The exact state is the chip; the rail under it is coarse on purpose and never
 * replaces it. The newest photo rides along as a still thumbnail — its loupe
 * lives in the history, so the docket keeps one thing to do on tap.
 */
export function LatestProgressCard({ order, note, onTrack }: Props) {
  const colors = useThemeColors();
  const reducedMotion = useReducedMotion();
  const open = useOrderSections((state) => state.open.history);
  const toggle = useOrderSections((state) => state.toggle);

  const meta = orderStateMeta(order);
  const atShop = collectsAtShop(order);
  const history = historyRows(order.timeline, {
    plainNotes: hasPlainHistory(order),
    fulfillmentMode: order.fulfillmentMode,
    paidInFull: paysInFull(order),
    beforePayment: startedBeforePayment(order),
    atShop,
  });
  const { packingProgress } = order;
  const packed = useMemo(
    () => packingPhotos({ packingProgress }),
    [packingProgress],
  );
  const rows = withPackingUpdates(history, packed);
  const latest = rows.at(-1) ?? null;
  // Cannot be paid in cash: the newest step ("Waiting for payment", "Ready for pickup") is not
  // what the client does next. GRIDGO's instruction leads instead; the history keeps the steps.
  const blockedLine = voucherCashBlockedLine(order);
  const title = blockedLine ?? latest?.title ?? null;
  const redundant = (order.state === "production" && title === meta.label) || repeatsPaymentCheck(meta, title);
  const headline = redundant ? null : title;
  // Expanded, the history leads with the hold too, and its payment step reads as past.
  const blockedHistory = voucherCashBlockedHistory(order);

  // Keyed on the fields it reads, so a live refresh that changes nothing does
  // not hand the photo links a new list to re-sign.
  const { state, productionProgress } = order;
  const progress = useMemo(
    () => progressView({ state, productionProgress }),
    [state, productionProgress],
  );
  const productionPhotos =
    progress?.kind === "photos" ? progress.photos : NO_PHOTOS;
  const photos = useMemo(
    () =>
      [...productionPhotos, ...packed].sort(
        (a, b) => (Date.parse(b.at ?? "") || 0) - (Date.parse(a.at ?? "") || 0),
      ),
    [productionPhotos, packed],
  );
  const packingIds = new Set(packed.map((photo) => photo.fileId));
  const { links, onStale } = useProductionPhotoLinks(photos);
  const newest = links[0] ?? null;
  const linkById = new Map(links.map((link) => [link.fileId, link]));

  const photoRows = photosByHistoryRow(history, productionPhotos);
  const waitingRow =
    progress?.kind === "waiting"
      ? ([...rows].reverse().find((row) => MAKING_STATES.includes(row.state)) ??
        latest)
      : null;

  const [topWidth, setTopWidth] = useState(0);
  const [textWidths, setTextWidths] = useState<TextWidths | null>(null);
  // When the status chip is the only production title, keep it on one line beside
  // the photo or give it the full row. A separate headline can wrap between words.
  const measuredTitle = headline ?? (order.state === "production" ? meta.label : null);
  const besidePhoto = topWidth - PHOTO_WIDTH - PHOTO_GAP;
  const photoBelow =
    newest != null && measuredTitle != null && topWidth > 0 && textWidths != null &&
    !fitsBeside({
      space: headline ? besidePhoto : besidePhoto - CHIP_INSETS,
      ...textWidths,
      lines: headline ? Number.MAX_SAFE_INTEGER : 1,
    });

  const stage = orderStageIndex(order.state, order.fulfillmentMode, atShop);
  const when = latest ? formatRelativeTime(latest.at) : null;
  const counts = [
    rows.length ? countLabel(rows.length, "update", "updates") : null,
    photos.length ? countLabel(photos.length, "photo", "photos") : null,
  ]
    .filter(Boolean)
    .join(" · ");

  // Printing beat the shop's own time: said beside the state, which stays exact.
  const early = readyEarlyLabel(order);
  const label = [
    "Latest progress",
    meta.label,
    early,
    headline && headline !== meta.label ? headline : null,
    when,
    note,
    progress?.kind === "waiting" ? WAITING_FOR_PHOTO : null,
    counts || null,
  ]
    .filter(Boolean)
    .join(". ");

  return (
    <View className="gg-card-flush">
      <Pressable
        onPress={() => toggle("history")}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ expanded: open }}
        accessibilityHint={
          open
            ? "Folds the full history away"
            : "Shows the full history with photos"
        }
        className="gap-3 px-4 py-3"
        style={({ pressed }) => (pressed ? { opacity: 0.8 } : undefined)}
      >
        {/* The photo sits beside the headline while every word of it fits there, and goes
            under it when one does not: at text 2.0 on 320, "Order completed" broke into
            "Order co / mpleted" (Astra, dev-finished-20261218). Decided by measuring. */}
        <View
          className={photoBelow ? "gap-3" : "flex-row gap-3"}
          onLayout={(event) => setTopWidth(event.nativeEvent.layout.width)}
          testID="latest-progress-top"
        >
          <View className={photoBelow ? "gap-2" : "min-w-0 flex-1 gap-2"}>
            {/* The time drops under the chip when both do not fit, rather than the two colliding. */}
            <View
              className="flex-row flex-wrap items-center justify-between gap-x-3 gap-y-1"
              testID="latest-progress-status"
            >
              <View className="min-w-0 max-w-full shrink flex-row flex-wrap gap-2">
                {MAKING_STATES.includes(order.state) && !headline && !newest ? (
                  <View className="max-w-full flex-row items-center gap-2">
                    <QuickActionIcon name="start" size={32} disabled={false} />
                    <Text className="shrink text-body-lg font-bold text-text-primary">{meta.label}</Text>
                  </View>
                ) : (
                  <StatusChip tone={meta.tone} label={meta.label} icon={meta.icon} />
                )}
                {early ? (
                  <StatusChip tone="success" label={early} icon="clock-check" />
                ) : null}
              </View>
              {when ? (
                <Text className="shrink-0 text-caption text-text-muted">
                  {when}
                </Text>
              ) : null}
            </View>
            {headline ? (
              <Text className="text-h3 text-text-primary">{headline}</Text>
            ) : null}
            {note ? (
              <Text className="text-body text-text-secondary">{note}</Text>
            ) : null}
          </View>
          {measuredTitle && newest ? (
            <TextMeasure
              text={measuredTitle}
              className={headline ? "text-h3" : "text-caption"}
              onMeasure={setTextWidths}
              testID="latest-progress-headline-measure"
            />
          ) : null}
          {newest ? (
            <View className="w-20 self-start" testID="latest-progress-photo">
              <SamplePhoto
                url={newest.url}
                expiresAt={newest.expiresAt}
                fileId={newest.fileId}
                onStale={onStale}
                altText={`Latest ${photoAlt(newest, packingIds.has(newest.fileId) ? "Packing photo" : "Progress photo").toLowerCase()}`}
                gutter="tight"
                emptyLabel="Will not load"
                interactive={false}
              />
            </View>
          ) : null}
        </View>

        <OrderStageRail
          currentIndex={stage}
          kind={fulfilmentRailKind(order.fulfillmentMode, atShop)}
          variant="compact"
        />
        {progress?.kind === "waiting" ? <WaitingForPhoto /> : null}
      </Pressable>

      <View className="mx-4 flex-row flex-wrap items-center justify-between gap-x-3 border-t border-outline-subtle py-2">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={open ? "Hide full history" : "Full history"}
          accessibilityState={{ expanded: open }}
          onPress={() => toggle("history")}
          className="gg-touch min-h-11 max-w-full flex-row items-center gap-1 py-1"
          style={({ pressed }) => pressed ? { opacity: 0.6 } : undefined}
        >
          <View className="min-w-0 shrink flex-row flex-wrap items-baseline gap-x-2 gap-y-0.5" testID="history-toggle-text">
            <Text className="max-w-full text-body font-medium text-text-primary">
              {open ? "Hide full history" : "Full history"}
            </Text>
            {counts ? <Text className="max-w-full shrink text-caption text-text-secondary">{counts}</Text> : null}
          </View>
          <View style={open ? { transform: [{ rotate: "180deg" }] } : undefined}>
            <ChevronDown size={16} color={colors.textSecondary} strokeWidth={2} aria-hidden />
          </View>
        </Pressable>
        {onTrack ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Track order"
            onPress={onTrack}
            className="gg-touch min-h-11 max-w-full flex-row items-center gap-1.5 rounded-pill bg-surface-variant px-3 py-1"
            style={({ pressed }) => pressed ? { opacity: 0.6 } : undefined}
          >
            <QuickActionIcon name="track" size={26} disabled={false} />
            <Text className="shrink text-body font-bold text-text-primary">Track order</Text>
          </Pressable>
        ) : null}
      </View>

      {open ? (
        <Animated.View
          entering={reducedMotion ? undefined : FadeIn.duration(180)}
          className="gap-4 border-t border-outline-subtle px-4 pb-4 pt-4"
        >
          <OrderTimeline
            rows={rows}
            currentState={order.state}
            lead={blockedHistory?.lead}
            pastNote={blockedHistory?.pastNote}
            renderBelow={(row) => {
              const packingPhoto = packed.find(
                (photo) => row.key === `packing:${photo.fileId}`,
              );
              const rowPhotos = packingPhoto
                ? [packingPhoto]
                : photoRows.get(row.key);
              const waiting =
                waitingRow?.key === row.key && progress?.kind === "waiting";
              if (!rowPhotos?.length && !waiting) return null;
              return (
                <View className="gap-2 pt-3">
                  {rowPhotos?.length ? (
                    <ProgressPhotoSheet
                      links={rowPhotos.flatMap(
                        (photo) => linkById.get(photo.fileId) ?? [],
                      )}
                      onStale={onStale}
                      label={packingPhoto ? "Packing photo" : "Progress photo"}
                    />
                  ) : null}
                  {waiting ? <WaitingForPhoto body={progress.body} /> : null}
                </View>
              );
            }}
          />
          {progress?.kind === "waiting" && !waitingRow ? (
            <WaitingForPhoto body={progress.body} />
          ) : null}
          {photos.length ? (
            <Text className="text-caption text-text-muted">
              Photos the print shop sent while making and packing your job. Tap
              one to see it full size.
            </Text>
          ) : null}
        </Animated.View>
      ) : null}
    </View>
  );
}
