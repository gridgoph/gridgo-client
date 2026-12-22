import { Image } from "expo-image";
import { House, Store } from "lucide-react-native";
import { useRef, useState } from "react";
import { ScrollView, Text, useWindowDimensions, View } from "react-native";

import { TextField } from "@/components/form/TextField";
import { Pressable } from "@/components/Pressable";
import { PrimaryButton } from "@/components/PrimaryButton";
import { SecondaryButton } from "@/components/SecondaryButton";
import { StarRating } from "@/components/StarRating";
import { Sheet } from "@/components/Sheet";
import { useThemeColors } from "@/hooks/useTheme";
import * as api from "@/lib/api";
import { userFacingError } from "@/lib/copy";
import { PHOTO_CACHE_POLICY, photoSource } from "@/lib/photoLinks";
import { REVIEW_VISIBILITY } from "@/lib/rating";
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

function TagChips({ tags, picked, onToggle, disabled }: {
  tags: readonly string[];
  picked: string[];
  onToggle: (tag: string) => void;
  disabled: boolean;
}) {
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
            disabled={disabled}
            accessibilityState={{ checked: on, disabled }}
            className={`min-h-11 max-w-full items-center justify-center rounded-pill py-1.5 border ${on ? "border-accent bg-accent" : "border-outline"} ${narrow ? "px-3" : "px-3.5"}`}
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
}) {
  const submitting = useRef(false);
  const [stars, setStars] = useState(0);
  const [tags, setTags] = useState<string[]>([]);
  const [comment, setComment] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const low = offersProblemReport(stars);
  const { short } = useCompact();

  const send = async () => {
    if (!stars || !orderId || submitting.current) return;
    submitting.current = true;
    setSending(true);
    setError(null);
    // Group feedback is private and takes the tags in its comment.
    const body = ratingBody(stars, tags, comment, rate ? "comment" : "list");
    try {
      await (rate ? rate(body) : api.rateOrder(orderId, body));
      onRated();
    } catch (failure) {
      if (apiErrorCode(failure) === "already_rated") onRated();
      else setError(userFacingError(failure, "Your rating was not sent. Try again."));
    } finally {
      submitting.current = false;
      setSending(false);
    }
  };

  const question = title ?? `How was ${shop?.name ?? "the shop"}?`;
  const form = (
    <View className={short ? "gap-3" : "gap-4"}>
      <View className={short ? "items-center gap-1.5" : "items-center gap-2"}>
        {shop ? <ShopInitials shop={shop} size={short ? 44 : 56} /> : null}
        <Text className={short ? "text-center text-h3 text-text-primary" : "text-center text-h2 text-text-primary"} accessibilityRole="header">
          {question}
        </Text>
        {!rate ? <Text className="text-center text-caption text-text-secondary">{REVIEW_VISIBILITY}</Text> : null}
      </View>
      <View className="items-center">
        <StarRating
          label="Stars"
          single
          describe={starWord}
          disabled={sending}
          value={stars}
          onChange={(next) => {
            // Crossing from praise to complaint changes the tag list.
            if (offersProblemReport(next) !== offersProblemReport(stars)) setTags([]);
            setStars(next);
          }}
        />
      </View>
      {stars ? (
        <View className="gap-2">
          <Text className="text-overline text-text-muted">{low ? "WHAT WENT WRONG?" : "WHAT WENT WELL?"}</Text>
          <TagChips
            tags={ratingTags(stars)}
            disabled={sending}
            picked={tags}
            onToggle={(tag) => setTags(tags.includes(tag) ? tags.filter((row) => row !== tag) : [...tags, tag])}
          />
        </View>
      ) : null}
      {low && onReportProblem ? (
        <View className="gap-1">
          <SecondaryButton label="Report a problem" disabled={sending} onPress={onReportProblem} />
          <Text className="text-caption text-text-secondary">Reprints and refunds need a separate report.</Text>
        </View>
      ) : null}
      <View className="gap-2">
        <Text className="text-overline text-text-muted">COMMENT (OPTIONAL)</Text>
        <TextField
          value={comment}
          onChangeText={setComment}
          editable={!sending}
          placeholder="What stood out?"
          multiline
          multilineMinHeight={68}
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
        <PrimaryButton
          onPress={() => void send()}
          disabled={!stars || !orderId || sending}
          busy={sending}
          label={sending ? "Sending…" : "Send rating"}
          tall
        />
        {onSkip ? (
          <Pressable onPress={onSkip} disabled={sending} accessibilityRole="button" className="min-h-11 items-center justify-center">
            <Text className="text-body-lg font-medium text-text-secondary">Not now</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );

  // Closing the pickup sheet moves this same draft onto the order. Keep its
  // scores, errors and in-flight guard together until this order unmounts.
  if (!onSkip) return <View className="gg-card">{form}</View>;
  return (
    <Sheet open onClose={onSkip} title={question} header="grabber" maxHeightRatio={0.96}>
      <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 8, paddingBottom: 4 }} keyboardShouldPersistTaps="handled">
        {form}
      </ScrollView>
    </Sheet>
  );
}
