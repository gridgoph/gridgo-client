import { Image } from "expo-image";
import {
  BadgeCheck,
  Book,
  BookOpen,
  CreditCard,
  DraftingCompass,
  FileText,
  Flag,
  House,
  IdCard,
  Newspaper,
  Printer,
  Shirt,
  Star,
  Sticker,
  X,
  type LucideIcon,
} from "lucide-react-native";
import { useState } from "react";
import { Text, View } from "react-native";

import { Pressable } from "@/components/Pressable";
import { useThemeColors } from "@/hooks/useTheme";
import { photoSource, photoVariant } from "@/lib/photoLinks";
import { photoCaption, type ProfilePhoto } from "@/lib/shopProfile";

/**
 * Profile photos are kept in memory only: nothing about a shop outlives the
 * visit to the map (plan section 6). The cache key still spares a re-signed
 * link a second download while the map is open.
 */
export const PROFILE_PHOTO_CACHE = "memory" as const;

/** The symbol GRIDGO's Add products gives a service, as a Lucide glyph. */
const SYMBOLS: Record<string, LucideIcon> = {
  document: FileText,
  id_photo: IdCard,
  flyer: Newspaper,
  brochure: BookOpen,
  sticker: Sticker,
  business_card: CreditCard,
  plans: DraftingCompass,
  banner: Flag,
  book: Book,
  shirt: Shirt,
};

export function ServiceSymbol({ symbol, size = 20, color }: { symbol: string; size?: number; color?: string }) {
  const colors = useThemeColors();
  const Icon = SYMBOLS[symbol] ?? Printer;
  return <Icon size={size} color={color ?? colors.textPrimary} strokeWidth={2} aria-hidden />;
}

/** The shop's logo, else its initials: yellow when it can take the job, grey when closed. */
export function ProfileAvatar({
  name,
  initials,
  home,
  logo,
  muted,
  onStale,
}: {
  name: string;
  initials: string;
  home: boolean;
  logo: { fileId?: string | null; thumbUrl?: string | null; thumbCacheKey?: string | null; downloadUrl?: string | null } | null;
  muted: boolean;
  /** A link that failed may have expired: ask for the profile again. */
  onStale?: () => void;
}) {
  const colors = useThemeColors();
  const { url, cacheKey } = photoVariant(logo, "thumb");
  // Failed for this link only: a fresh link after a re-read tries again.
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const failed = url != null && failedUrl === url;
  if (home) {
    return (
      <View className={muted ? "h-14 w-14 items-center justify-center rounded-card bg-surface-variant" : "h-14 w-14 items-center justify-center rounded-card bg-printer-home"}>
        <House size={26} color={muted ? colors.textMuted : colors.printerMarkInk} strokeWidth={2.25} aria-hidden />
      </View>
    );
  }
  if (url && !failed) {
    return (
      <Image
        testID="shop-profile-logo"
        source={photoSource(url, cacheKey)}
        cachePolicy={PROFILE_PHOTO_CACHE}
        contentFit="cover"
        onError={() => {
          setFailedUrl(url);
          onStale?.();
        }}
        accessibilityLabel={`${name} logo`}
        accessibilityIgnoresInvertColors
        style={{ width: 56, height: 56, borderRadius: 999, backgroundColor: colors.surfaceVariant }}
      />
    );
  }
  return (
    <View className={muted ? "h-14 w-14 items-center justify-center rounded-pill bg-surface-variant" : "h-14 w-14 items-center justify-center rounded-pill bg-action-yellow"}>
      <Text className={muted ? "text-h3 text-text-secondary" : "text-h3 text-action-yellow-on"}>{initials}</Text>
    </View>
  );
}

/** The blue verified mark beside the name; never drawn for a shop GRIDGO has not verified. */
export function VerifiedMark() {
  const colors = useThemeColors();
  return (
    <View testID="shop-profile-verified" accessible accessibilityLabel="Verified shop">
      <BadgeCheck size={20} color={colors.surface} fill={colors.verifiedTick} strokeWidth={2.25} aria-hidden />
    </View>
  );
}

/** A round close button, as on the map's cards. */
export function RoundClose({ onPress, label = "Close" }: { onPress: () => void; label?: string }) {
  const colors = useThemeColors();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} className="gg-touch items-center justify-center">
      <View className="h-9 w-9 items-center justify-center rounded-pill bg-surface-variant">
        <X size={18} color={colors.textPrimary} strokeWidth={2.25} aria-hidden />
      </View>
    </Pressable>
  );
}

/** Five stars, filled to the review's own. */
export function ReviewStars({ value, size = 14 }: { value: number; size?: number }) {
  const colors = useThemeColors();
  return (
    <View className="flex-row gap-0.5" accessible accessibilityLabel={`${value} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((star) => (
        <Star
          key={star}
          size={size}
          color={colors.ratingInk}
          fill={star <= value ? colors.ratingInk : "transparent"}
          strokeWidth={2}
          aria-hidden
        />
      ))}
    </View>
  );
}

/**
 * Photos three to a row, each a square cell (Image 1 and Image 2). A short last
 * row keeps its cells the same size.
 */
export function PhotoRows({
  photos,
  onPress,
  onStale,
}: {
  photos: ProfilePhoto[];
  onPress?: (photo: ProfilePhoto) => void;
  /** A photo that failed may have an expired link: ask for the profile again. */
  onStale?: () => void;
}) {
  const rows: ProfilePhoto[][] = [];
  for (let i = 0; i < photos.length; i += 3) rows.push(photos.slice(i, i + 3));
  return (
    <View className="gap-2">
      {rows.map((row) => (
        <View key={row[0].fileId} className="flex-row gap-2">
          {row.map((photo) => (
            <View key={photo.fileId} className="flex-1">
              <PhotoTile photo={photo} onPress={onPress ? () => onPress(photo) : undefined} onStale={onStale} />
            </View>
          ))}
          {row.length < 3 ? [...Array(3 - row.length)].map((_, i) => <View key={`gap${i}`} className="flex-1" />) : null}
        </View>
      ))}
    </View>
  );
}

/**
 * A square photo with its caption at the bottom left. Only the 400 px copy
 * loads here; the full photo waits for a tap.
 */
export function PhotoTile({
  photo,
  caption = photoCaption(photo),
  onPress,
  onStale,
}: {
  photo: ProfilePhoto;
  caption?: string;
  onPress?: () => void;
  /** Its signed link lives five minutes: a failure asks for the profile again (gridgo-client#111). */
  onStale?: () => void;
}) {
  const colors = useThemeColors();
  const { url, cacheKey } = photoVariant(photo, "thumb");
  // Failed for this link only: a fresh link after a re-read tries again.
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const failed = url != null && failedUrl === url;
  const body = (
    <View className="w-full overflow-hidden rounded-card bg-surface-variant" style={{ aspectRatio: 1 }}>
      {url && !failed ? (
        <Image
          testID={`shop-photo-${photo.fileId}`}
          source={photoSource(url, cacheKey)}
          cachePolicy={PROFILE_PHOTO_CACHE}
          contentFit="cover"
          recyclingKey={photo.fileId}
          onError={() => {
            setFailedUrl(url);
            onStale?.();
          }}
          accessibilityIgnoresInvertColors
          style={{ width: "100%", height: "100%" }}
        />
      ) : null}
      {/* A dark band keeps the caption legible on any photo, in both themes. */}
      <View className="absolute bottom-0 left-0 right-0 px-2 pb-1.5 pt-3" style={{ backgroundColor: colors.scrim }}>
        <Text className="text-caption font-bold text-white" numberOfLines={1}>
          {caption}
        </Text>
      </View>
    </View>
  );
  if (!onPress) return body;
  return (
    <Pressable onPress={onPress} accessibilityRole="imagebutton" accessibilityLabel={`${caption}. See it full size`}>
      {body}
    </Pressable>
  );
}
