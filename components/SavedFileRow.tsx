import { Check, CircleAlert, ExternalLink, Trash2 } from "lucide-react-native";
import { ActivityIndicator, Text, View } from "react-native";
import { PrintSticker } from "@/components/PrintSticker";
import { SecondaryButton } from "@/components/SecondaryButton";
import { Pressable } from "@/components/Pressable";

import { CropMarkFrame } from "@/components/CropMarkFrame";
import { SamplePhoto } from "@/components/SamplePhoto";
import { useThemeColors } from "@/hooks/useTheme";
import type { SavedFile } from "@/lib/api";
import { formatStorage, savedDateLine, savedFileKind, savedFileType, unavailableLine } from "@/lib/myFiles";

type Props = {
  file: SavedFile;
  /** The way this file is used from here: on a new order, or on the item being made. */
  use: {
    label: string;
    onPress: () => void;
    refusal?: string | null;
    busy?: boolean;
    attached?: boolean;
    disabled?: boolean;
  };
  onDelete: () => void;
  /** Open the original on a freshly signed link. */
  onOpen: () => void;
  opening?: boolean;
  /** Why the last Open failed; Open again is the retry. */
  openError?: string | null;
  /** Asks the screen for a fresh read once the signed picture has run out. */
  onStale: () => Promise<unknown> | void;
  /** Hide delete while choosing a file for an item. */
  deletable?: boolean;
  divided?: boolean;
};

/**
 * One saved file: what it looks like, what it is, and what can be done with it.
 *
 * The picture sits in the same crop marks as a shop's samples, because that is
 * what saved artwork is — a sheet waiting to be trimmed — and tapping it opens
 * the full picture. A file with no picture (a Word document, a PDF whose
 * thumbnail is not ready) gets its type instead, and "Open" hands the original
 * to the phone. Nothing here is yellow: a list of equals has no one action.
 */
export function SavedFileRow({
  file,
  use,
  onDelete,
  onOpen,
  opening = false,
  openError = null,
  onStale,
  deletable = true,
  divided = false,
}: Props) {
  const colors = useThemeColors();
  const type = savedFileType(file);
  const kind = savedFileKind(file);
  const unavailable = unavailableLine(file);
  const facts = [type, formatStorage(file.size)].join(" · ");

  return (
    <View
      className={divided ? "gap-3 border-t border-outline-subtle px-4 py-4" : "gap-3 px-4 py-4"}
      accessibilityLabel={`${file.originalFilename}, ${facts}, ${savedDateLine(file.savedAt)}`}
    >
      <View className="flex-row items-start gap-3">
        <View className="w-20">
          {file.previewUrl ? (
            <SamplePhoto
              url={file.previewUrl}
              expiresAt={file.expiresAt}
              onStale={onStale}
              altText={`Preview of ${file.originalFilename}`}
              gutter="tight"
              contentFit="contain"
            />
          ) : (
            <TypeTile image={file.detectedContentType.startsWith("image/")} />
          )}
        </View>
        <View className="min-w-0 flex-1 gap-0.5 pt-1">
          <Text className="text-body font-bold text-text-primary">
            {file.originalFilename}
          </Text>
          <Text className="text-caption text-text-secondary">{facts}</Text>
          <Text className="text-caption text-text-secondary">
            {kind ? `${kind} · ${savedDateLine(file.savedAt)}` : savedDateLine(file.savedAt)}
          </Text>
        </View>
      </View>

      {unavailable ? (
        <View className="flex-row items-start gap-2">
          <View className="pt-0.5">
            <CircleAlert size={16} color={colors.warning} strokeWidth={2} aria-hidden />
          </View>
          <Text className="min-w-0 flex-1 text-body text-text-secondary">{unavailable}</Text>
        </View>
      ) : null}

      <View className="flex-row flex-wrap items-center gap-2">
        {use.busy || use.attached ? (
          <View
            accessible
            accessibilityRole={use.busy ? "progressbar" : "text"}
            accessibilityLiveRegion="polite"
            accessibilityLabel={`${use.busy ? "Adding…" : "Attached"}: ${file.originalFilename}`}
            accessibilityState={{ busy: Boolean(use.busy) }}
            className="min-h-11 min-w-36 flex-1 flex-row items-center justify-center gap-2 rounded-field bg-surface-variant px-3"
          >
            {use.busy ? <ActivityIndicator size="small" color={colors.textPrimary} /> : (
              <Check size={18} color={colors.success} aria-hidden />
            )}
            <Text className="shrink text-button text-text-primary">{use.busy ? "Adding…" : "Attached"}</Text>
          </View>
        ) : (
          <SecondaryButton
            label={use.label}
            className="min-w-36 flex-1"
            onPress={use.onPress}
            disabled={use.disabled || Boolean(use.refusal)}
            accessibilityLabel={`${use.label}: ${file.originalFilename}`}
            accessibilityHint={use.refusal ?? undefined}
          />
        )}
        {file.unavailable ? null : (
          <QuietButton
            icon={ExternalLink}
            label={opening ? "Opening…" : openError ? "Try again" : "Open"}
            accessibilityLabel={`${openError ? "Try opening" : "Open"} ${file.originalFilename}`}
            disabled={opening}
            onPress={onOpen}
          />
        )}
        {deletable ? (
          <QuietButton
            icon={Trash2}
            label="Delete"
            accessibilityLabel={`Delete ${file.originalFilename}`}
            tone="error"
            onPress={onDelete}
          />
        ) : null}
      </View>
      {use.refusal ? <Text className="text-caption text-text-secondary">{use.refusal}</Text> : null}
      {openError ? (
        <View className="flex-row items-start gap-2" accessibilityRole="alert">
          <View className="pt-0.5">
            <CircleAlert size={16} color={colors.error} strokeWidth={2} aria-hidden />
          </View>
          <Text className="min-w-0 flex-1 text-body text-error">{openError}</Text>
        </View>
      ) : null}
    </View>
  );
}

/** A file with no picture: its kind, on the same trimmed sheet. */
function TypeTile({ image }: { image: boolean }) {
  return (
    <CropMarkFrame gutter="tight">
      <View className="w-full items-center justify-center" style={{ aspectRatio: 1 }} aria-hidden>
        <PrintSticker name={image ? "photo" : "document"} size={38} />
      </View>
    </CropMarkFrame>
  );
}

function QuietButton({
  icon: Icon,
  label,
  accessibilityLabel,
  tone,
  disabled = false,
  onPress,
}: {
  icon: typeof Trash2;
  label: string;
  accessibilityLabel: string;
  tone?: "error";
  disabled?: boolean;
  onPress: () => void;
}) {
  const colors = useThemeColors();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled }}
      className={disabled ? "gg-disabled min-h-11 min-w-11 max-w-full flex-row items-center justify-center gap-1 px-1" : "min-h-11 min-w-11 max-w-full flex-row items-center justify-center gap-1 px-1"}
      style={({ pressed }) => (pressed && !disabled ? { opacity: 0.7 } : undefined)}
    >
      <Icon size={16} color={tone === "error" ? colors.error : colors.textSecondary} strokeWidth={2} aria-hidden />
      {tone !== "error" && <Text className="shrink text-body font-medium text-text-primary">{label}</Text>}
    </Pressable>
  );
}
