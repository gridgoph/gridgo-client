import { Image, Text, View } from "react-native";

import { PrintSticker } from "@/components/PrintSticker";
import { SecondaryButton } from "@/components/SecondaryButton";
import { useApproval } from "@/store/approval";

/** Shared evidence picker. A file the client can preview may still be uploading. */
export function SamplePhotoField({
  scope,
  reviewed,
  disabled,
}: {
  scope: string;
  reviewed?: string;
  disabled: boolean;
}) {
  const photo = useApproval((state) => state.samplePhotos[scope]);
  const uploading = photo?.phase === "sending";
  return (
    <View className="gap-2">
      {photo?.localUri ? (
        <View className="flex-row items-center gap-3">
          <Image
            source={{ uri: photo.localUri }}
            accessibilityLabel="Photo of the sample you received"
            className="h-16 w-16 rounded-field bg-surface-variant"
            resizeMode="contain"
          />
          <View className="min-w-0 flex-1 gap-1">
            <Text className="text-body text-text-primary" numberOfLines={2} ellipsizeMode="middle">
              {photo.fileName ?? "Sample photo"}
            </Text>
            {photo.phase === "stored" ? (
              <Text className="text-caption text-success" accessibilityLiveRegion="polite">Photo saved</Text>
            ) : null}
          </View>
        </View>
      ) : null}
      {photo?.error ? (
        <Text className="text-caption text-error" accessibilityRole="alert">{photo.error}</Text>
      ) : null}
      <SecondaryButton
        icon={<PrintSticker name="photo" size={26} />}
        label={uploading ? "Uploading photo…" : photo?.localUri ? "Choose another photo" : "Add sample photo"}
        accessibilityLabel={uploading ? "Uploading photo" : photo?.localUri ? "Choose another photo" : "Add a photo of the sample"}
        onPress={() => void useApproval.getState().pickSamplePhoto(scope, reviewed)}
        busy={uploading}
        disabled={disabled || uploading}
        tall
      />
    </View>
  );
}
