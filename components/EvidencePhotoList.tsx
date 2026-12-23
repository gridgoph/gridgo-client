import { RotateCw, Trash2 } from "lucide-react-native";
import { Image, Pressable, Text, View } from "react-native";

import { PrintSticker } from "@/components/PrintSticker";
import { SecondaryButton } from "@/components/SecondaryButton";
import { UploadBar, useSlowCheck } from "@/components/upload/UploadBar";
import { useThemeColors } from "@/hooks/useTheme";
import type { ImageUpload } from "@/lib/imageUpload";
import { uploadStage, uploadStageLine } from "@/lib/upload/policy";

type Props = {
  photos: readonly ImageUpload[];
  max: number;
  disabled?: boolean;
  onAdd: () => void;
  onRemove: (key: string) => void;
  /** Send a failed photo again without the picker. */
  onRetry?: (key: string) => void;
};

/**
 * Photos on their way to GRIDGO, one row each: a thumbnail, where the upload
 * stands in words, and a remove control. Sending shows a percentage, then
 * "Checking photo…" once every byte is out; "Uploaded" only once the server
 * has the file. A failed one says why, keeps the photo, and can be sent again.
 */
export function EvidencePhotoList({ photos, max, disabled, onAdd, onRemove, onRetry }: Props) {
  return (
    <View className="gap-2">
      {photos.map((slot, index) => (
        <EvidencePhotoRow
          key={slot.key}
          slot={slot}
          index={index}
          disabled={disabled}
          onRemove={() => onRemove(slot.key)}
          onRetry={onRetry && slot.localUri ? () => onRetry(slot.key) : undefined}
        />
      ))}
      {photos.length < max ? <SecondaryButton icon={<PrintSticker name="photo" size={24} />} label="Add a photo" disabled={disabled} onPress={onAdd} /> : null}
    </View>
  );
}

function EvidencePhotoRow({
  slot,
  index,
  disabled,
  onRemove,
  onRetry,
}: {
  slot: ImageUpload;
  index: number;
  disabled?: boolean;
  onRemove: () => void;
  onRetry?: () => void;
}) {
  const colors = useThemeColors();
  const sending = slot.phase === "sending";
  const stage = uploadStage(slot.progress);
  const slow = useSlowCheck(sending && stage === "checking");
  return (
    <View className="gg-card gap-2 p-3">
      <View className="flex-row items-center gap-3">
        {slot.localUri ? (
          <Image
            source={{ uri: slot.localUri }}
            accessibilityLabel={`Photo ${index + 1}`}
            resizeMode="cover"
            style={{ width: 48, height: 48, borderRadius: 8 }}
          />
        ) : null}
        <View className="min-w-0 flex-1 gap-1">
          <Text numberOfLines={1} className="text-body text-text-primary">{slot.fileName || `Photo ${index + 1}`}</Text>
          <Text
            className={slot.phase === "failed" ? "text-caption text-error" : "text-caption text-text-muted"}
            accessibilityLiveRegion="polite"
          >
            {slot.phase === "failed"
              ? slot.error
              : sending
                ? uploadStageLine(stage, slot.progress, { slow, noun: "photo" })
                : "Uploaded"}
          </Text>
          {sending ? <UploadBar stage={stage} progress={slot.progress} /> : null}
        </View>
        <Pressable
          disabled={disabled}
          onPress={onRemove}
          accessibilityRole="button"
          accessibilityState={{ disabled: !!disabled }}
          accessibilityLabel={`Remove photo ${index + 1}`}
          className="gg-touch items-center justify-center"
        >
          <Trash2 size={18} color={colors.textSecondary} strokeWidth={2} aria-hidden />
        </Pressable>
      </View>
      {slot.phase === "failed" && onRetry ? (
        <Pressable
          disabled={disabled}
          accessibilityState={{ disabled: !!disabled }}
          onPress={onRetry}
          accessibilityRole="button"
          accessibilityLabel={`Send photo ${index + 1} again`}
          className="gg-touch flex-row items-center justify-center gap-1 px-1"
        >
          <RotateCw size={16} color={colors.textPrimary} strokeWidth={2} aria-hidden />
          <Text className="text-caption font-medium text-text-primary">Try again</Text>
        </Pressable>
      ) : null}
    </View>
  );
}
