import { Image } from "expo-image";
import { CircleAlert, House, Star, Store } from "lucide-react-native";
import { useState } from "react";
import { ScrollView, Text, useWindowDimensions, View } from "react-native";

import { TextField } from "@/components/form/TextField";
import { Pressable } from "@/components/Pressable";
import { Sheet } from "@/components/Sheet";
import { useThemeColors } from "@/hooks/useTheme";
import * as api from "@/lib/api";
import { userFacingError } from "@/lib/copy";
import { PHOTO_CACHE_POLICY, photoSource } from "@/lib/photoLinks";
import { apiErrorCode } from "@/lib/whoPrints";
import { initials } from "@/lib/printerMap";
import {
  offersProblemReport,
  RATING_COMMENT_MAX,
  ratingBody,
  ratingTags,
  starWord,
  type RatingBody,
} from "@/lib/shopRatings";

/** Who is being rated: a shop by name and logo, or a home printer (never a person's photo). */
export type RatedShop = {
  name: string;
  home: boolean;
  logoUrl?: string | null;
  logoCacheKey?: string | null;
  /** False when the phone never saw the shop's name ("the shop"): no initials to draw. */
  named?: boolean;
};

/** The shop's logo, else its initials on a quiet tile; a house for a home printer. */
export function ShopInitials({ shop, size = 56 }: { shop: RatedShop; size?: number }) {
  const colors = useThemeColors();
  const [failed, setFailed] = useState(false);
  const box = { width: size, height: size, borderRadius: Math.round(size / 4) };
  if (shop.home) {
    return (
      <View className="items-center justify-center bg-printer-home" style={box}>
        <House size={size * 0.45} color={colors.printerMarkInk} strokeWidth={2.25} aria-hidden />
      </View>
    );
  }
  const source = photoSource(shop.logoUrl, shop.logoCacheKey);
  if (source && !failed) {
    return (
      <Image
        source={source}
        cachePolicy={PHOTO_CACHE_POLICY}
        contentFit="cover"
        onError={() => setFailed(true)}
        accessible
        accessibilityRole="image"
        accessibilityLabel={`${shop.name} logo`}
        accessibilityIgnoresInvertColors
        style={[box, { backgroundColor: colors.surfaceVariant }]}
      />
    );
  }
  return (
    <View className="items-center justify-center bg-surface-variant" style={box}>
      {shop.named === false ? (
        <Store size={size * 0.45} color={colors.ratingInk} strokeWidth={2} aria-hidden />
      ) : (
        <Text className="font-bold text-rating-ink" style={{ fontSize: size * 0.34, lineHeight: size * 0.42 }}>
          {initials(shop.name)}
        </Text>
      )}
    </View>
  );
}

/** A phone under 800pt tall (360x740 and the like) gets the same panel, tighter, so it still fits without scrolling. */
function useCompact(): { short: boolean; narrow: boolean } {
  const { width, height } = useWindowDimensions();
  return { short: height < 800, narrow: width < 380 };
}

function Stars({ value, onChange }: { value: number; onChange: (stars: number) => void }) {
  const colors = useThemeColors();
  const { short } = useCompact();
  return (
    <View className="flex-row justify-center gap-0.5" accessibilityRole="radiogroup" accessibilityLabel="Stars">
      {[1, 2, 3, 4, 5].map((stars) => {
        const on = stars <= value;
        return (
          <Pressable
            key={stars}
            onPress={() => onChange(stars)}
            accessibilityRole="radio"
            accessibilityState={{ selected: value === stars }}
            accessibilityLabel={`${stars} ${stars === 1 ? "star" : "stars"}, ${starWord(stars)}`}
            className={short ? "h-12 w-12 items-center justify-center" : "h-14 w-14 items-center justify-center"}
          >
            <Star
              size={short ? 32 : 36}
              color={on ? colors.brand : colors.textMuted}
              fill={on ? colors.actionYellow : "transparent"}
              strokeWidth={1.5}
              aria-hidden
            />
          </Pressable>
        );
      })}
    </View>
  );
}

function TagChips({ tags, picked, onToggle }: { tags: readonly string[]; picked: string[]; onToggle: (tag: string) => void }) {
  const { narrow } = useCompact();
  return (
    <View className={narrow ? "flex-row flex-wrap gap-1.5" : "flex-row flex-wrap gap-2"}>
      {tags.map((tag) => {
        const on = picked.includes(tag);
        return (
          <Pressable
            key={tag}
            onPress={() => onToggle(tag)}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: on }}
            className={`h-11 flex-row items-center rounded-pill border ${on ? "border-accent bg-accent" : "border-outline"} ${narrow ? "px-3" : "px-3.5"}`}
          >
            <Text className={on ? "text-body font-medium text-accent-on" : "text-body font-medium text-text-primary"}>{tag}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/**
 * The rating itself (report 18CA1296): stars, the tags they invite, an
 * optional comment and Send rating. 1–3 stars also point at a problem report,
 * which is a separate thing from the rating.
 */
export function RatingForm({
  shop,
  orderId,
  onRated,
  onSkip,
  onReportProblem,
  rate = null,
  title,
  tagsIn = "list",
}: {
  /** Absent for a group's private feedback, which shows on no shop. */
  shop?: RatedShop | null;
  orderId: string;
  onRated: () => void;
  /** Not now: only the panel after pickup offers it. */
  onSkip?: () => void;
  onReportProblem?: () => void;
  /** Where the stars go; the order's own review unless a group sends private feedback. */
  rate?: ((body: RatingBody) => Promise<unknown>) | null;
  title?: string;
  tagsIn?: "list" | "comment";
}) {
  const colors = useThemeColors();
  const [stars, setStars] = useState(0);
  const [tags, setTags] = useState<string[]>([]);
  const [comment, setComment] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const low = offersProblemReport(stars);
  const { short } = useCompact();

  const send = async () => {
    if (!stars) return;
    setSending(true);
    setError(null);
    const body = ratingBody(stars, tags, comment, tagsIn);
    try {
      await (rate ? rate(body) : api.rateOrder(orderId, body));
      onRated();
    } catch (failure) {
      if (apiErrorCode(failure) === "already_rated") onRated();
      else setError(userFacingError(failure, "Your rating was not sent. Try again."));
    } finally {
      setSending(false);
    }
  };

  return (
    <View className={short ? "gap-3" : "gap-4"}>
      <View className={short ? "items-center gap-1.5" : "items-center gap-2"}>
        {shop ? <ShopInitials shop={shop} size={short ? 44 : 56} /> : null}
        <Text className={short ? "text-center text-h3 text-text-primary" : "text-center text-h2 text-text-primary"} accessibilityRole="header">
          {title ?? `How was ${shop?.name ?? "the shop"}?`}
        </Text>
        {shop ? (
          <Text className={short ? "text-center text-body text-text-secondary" : "text-center text-body-lg text-text-secondary"}>
            Your stars show on their shop, so others know who prints well.
          </Text>
        ) : null}
      </View>
      <View className={short ? "items-center" : "items-center gap-1"}>
        <Stars
          value={stars}
          onChange={(next) => {
            // Crossing from praise to complaint changes the tag list.
            if (offersProblemReport(next) !== offersProblemReport(stars)) setTags([]);
            setStars(next);
          }}
        />
        <Text className="min-h-6 text-body-lg font-bold text-text-primary" accessibilityLiveRegion="polite">
          {starWord(stars)}
        </Text>
      </View>
      {stars ? (
        <View className="gap-2">
          <Text className="text-overline text-text-muted">{low ? "WHAT WENT WRONG?" : "WHAT WENT WELL?"}</Text>
          <TagChips
            tags={ratingTags(stars)}
            picked={tags}
            onToggle={(tag) => setTags(tags.includes(tag) ? tags.filter((row) => row !== tag) : [...tags, tag])}
          />
        </View>
      ) : null}
      {low ? (
        <View className={short ? "flex-row gap-2 rounded-card bg-notice-tint px-4 py-2.5" : "flex-row gap-2 rounded-card bg-notice-tint px-4 py-3"}>
          <CircleAlert size={18} color={colors.warning} strokeWidth={2} style={{ marginTop: 2 }} aria-hidden />
          <Text className="min-w-0 flex-1 text-body text-text-primary">
            Print came out wrong?{" "}
            <Text
              onPress={onReportProblem}
              accessibilityRole="link"
              className="font-bold text-rating-ink underline"
            >
              Report a problem
            </Text>{" "}
            for a reprint or refund. Your rating stays separate.
          </Text>
        </View>
      ) : null}
      <View className="gap-2">
        <Text className="text-overline text-text-muted">COMMENT (OPTIONAL)</Text>
        <TextField
          value={comment}
          onChangeText={setComment}
          placeholder={low ? "What went wrong? (optional)" : "Anything others should know?"}
          accessibilityLabel="Comment (optional)"
          maxLength={RATING_COMMENT_MAX}
        />
      </View>
      {error ? (
        <Text className="text-caption text-error" accessibilityRole="alert">
          {error}
        </Text>
      ) : null}
      <View className={short ? "gap-0.5" : "gap-1"}>
        <Pressable
          onPress={() => void send()}
          disabled={!stars || sending}
          accessibilityRole="button"
          accessibilityState={{ disabled: !stars || sending }}
          className={`gg-btn-primary ${short ? "h-12" : "h-14"}${!stars || sending ? " gg-disabled" : ""}`}
        >
          <Text className="text-body-lg font-bold text-action-yellow-on">{sending ? "Sending…" : "Send rating"}</Text>
        </Pressable>
        {onSkip ? (
          <Pressable onPress={onSkip} accessibilityRole="button" className="h-11 items-center justify-center">
            <Text className="text-body-lg font-medium text-text-secondary">Not now</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

/** The panel that pops up right after the PIN hand-over. Skippable; the card stays on the order. */
export function RatingPrompt({
  open,
  shop,
  orderId,
  onRated,
  onSkip,
  onReportProblem,
}: {
  open: boolean;
  shop: RatedShop;
  orderId: string;
  onRated: () => void;
  onSkip: () => void;
  onReportProblem: () => void;
}) {
  return (
    <Sheet open={open} onClose={onSkip} title={`How was ${shop.name}?`} header="grabber" maxHeightRatio={0.96}>
      <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 8, paddingBottom: 4 }} keyboardShouldPersistTaps="handled">
        <RatingForm shop={shop} orderId={orderId} onRated={onRated} onSkip={onSkip} onReportProblem={onReportProblem} />
      </ScrollView>
    </Sheet>
  );
}
