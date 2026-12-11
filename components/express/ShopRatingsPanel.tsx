import { Star, X } from "lucide-react-native";
import { useEffect, useState } from "react";
import { ScrollView, Text, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ShopInitials } from "@/components/express/ShopRating";
import { Pressable } from "@/components/Pressable";
import { SkeletonLine } from "@/components/Skeleton";
import { useThemeColors } from "@/hooks/useTheme";
import * as api from "@/lib/api";
import type { ExpressFulfilment } from "@/lib/express";
import { userFacingError } from "@/lib/copy";
import { isHomePrinter } from "@/lib/homePrinter";
import { photoVariant } from "@/lib/photoLinks";
import { cardTotal, closedWords, isOpenPrinter, isVerifiedPrinter } from "@/lib/printerMap";
import {
  acceptWords,
  answerWords,
  barShare,
  kindLine,
  queueWords,
  ratingsCountWords,
  reviewDate,
  reviewText,
  type ShopRatingSummary,
} from "@/lib/shopRatings";

function SmallStars({ value, size = 14 }: { value: number; size?: number }) {
  const colors = useThemeColors();
  return (
    <View className="flex-row gap-0.5" aria-hidden>
      {[1, 2, 3, 4, 5].map((star) => (
        <Star
          key={star}
          size={size}
          color={colors.ratingInk}
          fill={star <= Math.round(value) ? colors.ratingInk : "transparent"}
          strokeWidth={2}
        />
      ))}
    </View>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <View className="min-w-0 flex-1 gap-0.5 rounded-card bg-surface-variant px-3 py-2.5" accessible accessibilityLabel={`${label} ${value}`}>
      <Text className="text-caption text-text-muted">{label}</Text>
      <Text className="text-body-lg font-bold text-text-primary">{value}</Text>
    </View>
  );
}

function Summary({ summary, now }: { summary: ShopRatingSummary; now: number }) {
  // A phone under 800pt tall keeps the whole panel over the map without scrolling.
  const short = useWindowDimensions().height < 800;
  const latest = summary.latestReview;
  const said = reviewText(latest);
  const when = reviewDate(latest?.createdAt ?? null, now);
  return (
    <View className="gap-3">
      <View className="flex-row items-center gap-4">
        <View
          className="items-center"
          accessible
          accessibilityLabel={`${summary.average.toFixed(1)} out of 5, ${ratingsCountWords(summary.count)}`}
        >
          <Text className="font-bold text-text-primary" style={short ? { fontSize: 44, lineHeight: 50 } : { fontSize: 52, lineHeight: 58 }}>
            {summary.average.toFixed(1)}
          </Text>
          <SmallStars value={summary.average} />
          <Text className="mt-1 text-body text-text-secondary">{ratingsCountWords(summary.count)}</Text>
        </View>
        <View className="min-w-0 flex-1 gap-1.5">
          {summary.starBars.map((bar) => (
            <View
              key={bar.stars}
              className="flex-row items-center gap-2"
              accessible
              accessibilityLabel={`${bar.stars} stars, ${bar.count}`}
            >
              <Text className="w-3 text-caption text-text-secondary">{bar.stars}</Text>
              <View className="h-2 min-w-0 flex-1 overflow-hidden rounded-pill bg-outline">
                <View
                  className="h-2 rounded-pill bg-action-yellow"
                  style={{ width: `${Math.max(bar.count ? 2 : 0, barShare(bar.count, summary.count) * 100)}%` }}
                />
              </View>
            </View>
          ))}
        </View>
      </View>

      <View className="flex-row gap-2">
        <Fact label="Accepts" value={acceptWords(summary.acceptRate)} />
        <Fact label="Answers in" value={answerWords(summary.averageAnswerSeconds)} />
        <Fact label="GRIDGO queue" value={queueWords(summary.jobsAhead)} />
      </View>

      {summary.topTags.length ? (
        <View className="flex-row flex-wrap gap-1.5">
          {summary.topTags.map((row) => (
            <View key={row.tag} className="rounded-pill bg-surface-variant px-2.5 py-2">
              <Text className="text-body font-medium text-text-primary">
                {row.tag} · {row.count}
              </Text>
            </View>
          ))}
        </View>
      ) : null}

      {latest ? (
        <View className="gap-1 rounded-card bg-surface-variant px-4 py-3" accessible>
          <View className="flex-row items-center gap-1.5">
            <Text className="text-body font-bold text-text-primary">{latest.reviewer}</Text>
            <Text className="text-body text-text-muted">·</Text>
            <SmallStars value={latest.qualityStars} size={13} />
            <Text className="min-w-0 flex-1 text-right text-body text-text-muted" numberOfLines={1}>
              {when ?? ""}
            </Text>
          </View>
          {said ? (
            <Text className="text-body-lg text-text-primary" numberOfLines={2}>
              {said}
            </Text>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

/**
 * A shop's ratings, from the stars on its map card (report 18CA1296): a panel
 * over the map that keeps the header and chips. GRIDGO sends the summary from
 * the fifth review; before that there is nothing to show and no badge.
 */
export function ShopRatingsPanel({
  card,
  fulfilment,
  sending,
  held,
  onSend,
  onClose,
  onLayout,
  maxHeight,
}: {
  /** The map's printers are being read again, or that read failed: Send waits (gridgo-client#546). */
  held?: boolean;
  card: api.ExpressShop;
  fulfilment: ExpressFulfilment;
  sending?: boolean;
  onSend: () => void;
  onClose: () => void;
  onLayout?: (height: number) => void;
  /** The map's height: the panel covers it at most, and scrolls only past that. */
  maxHeight?: number;
}) {
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const [summary, setSummary] = useState<ShopRatingSummary | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [error, setError] = useState<string | null>(null);
  // When the summary arrived: "2 days ago" is counted from then.
  const [loadedAt, setLoadedAt] = useState(0);
  const home = isHomePrinter(card);
  const name = home ? "Home printer" : card.name;
  const open = isOpenPrinter(card);
  const canSend = open && cardTotal(card) != null && !sending && !held;
  const label = sending ? "Sending…" : open ? `Send to ${home ? "home printer" : card.name}` : closedWords(card, fulfilment);

  // Bumped by Try again; the read below runs once per shop and per attempt.
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let alive = true;
    api
      .getShopRatings(card.supplierId)
      .then((value) => {
        if (!alive) return;
        setSummary(value);
        setLoadedAt(Date.now());
        setState("ready");
      })
      .catch((failure: unknown) => {
        if (!alive) return;
        setError(userFacingError(failure, "Ratings did not load. Try again."));
        setState("error");
      });
    return () => {
      alive = false;
    };
  }, [card.supplierId, attempt]);

  return (
    <View
      onLayout={(event) => onLayout?.(event.nativeEvent.layout.height)}
      className="rounded-t-card border-t border-outline bg-surface"
      style={{ paddingBottom: Math.max(insets.bottom, 16), maxHeight }}
      accessibilityLabel={`${name} ratings`}
    >
      <View className="items-center pb-1 pt-2">
        <View className="h-1 w-10 rounded-pill bg-outline" />
      </View>
      <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 8, gap: 12 }} bounces={false}>
        <View className="flex-row items-center gap-3">
          {(() => {
            const logo = photoVariant(card.logo, "thumb");
            return <ShopInitials shop={{ name, home, logoUrl: logo.url, logoCacheKey: logo.cacheKey }} size={56} />;
          })()}
          <View className="min-w-0 flex-1">
            <Text className="text-h3 text-text-primary" numberOfLines={1} accessibilityRole="header">
              {name}
            </Text>
            <Text className="text-body text-text-secondary" numberOfLines={1}>
              {kindLine({ home, verified: isVerifiedPrinter(card), open })}
            </Text>
          </View>
          <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close ratings" className="gg-touch items-center justify-center">
            <X size={24} color={colors.textPrimary} strokeWidth={2} aria-hidden />
          </Pressable>
        </View>

        {state === "loading" ? (
          <View className="gap-3 py-2" accessibilityRole="progressbar" accessibilityLabel="Loading ratings">
            <SkeletonLine width="w-1/3" height="h-12" />
            <SkeletonLine width="w-full" height="h-16" />
            <SkeletonLine width="w-2/3" height="h-8" />
          </View>
        ) : state === "error" ? (
          <View className="gap-2 py-2">
            <Text className="text-body text-text-secondary">{error}</Text>
            <Pressable
              onPress={() => {
                setState("loading");
                setAttempt((value) => value + 1);
              }}
              accessibilityRole="button"
              className="gg-btn-secondary"
            >
              <Text className="text-button text-text-primary">Try again</Text>
            </Pressable>
          </View>
        ) : summary ? (
          <Summary summary={summary} now={loadedAt} />
        ) : (
          <Text className="py-2 text-body text-text-secondary">No ratings to show yet.</Text>
        )}

        <Pressable
          onPress={onSend}
          disabled={!canSend}
          accessibilityRole="button"
          accessibilityState={{ disabled: !canSend }}
          className={canSend ? "gg-btn-primary h-14" : "gg-btn-primary h-14 gg-disabled"}
        >
          <Text className="text-body-lg font-bold text-action-yellow-on" numberOfLines={1}>
            {label}
          </Text>
        </Pressable>
      </ScrollView>
    </View>
  );
}
