import { CircleAlert, FileText, Image as ImageIcon, RotateCw, X } from "lucide-react-native";
import { Pressable, Text, View } from "react-native";

import { UploadBar, useAnnouncePhase, useSlowCheck } from "@/components/upload/UploadBar";
import { useThemeColors } from "@/hooks/useTheme";
import { uploadPhaseWords, uploadStage, uploadStageLine } from "@/lib/upload/policy";

/**
 * A file on its way to GRIDGO, as one row of a list.
 *
 * Three honest states: sending with a percentage, checking once every byte is
 * out (GRIDGO is storing and reading it; never "100%"), or not sent with the
 * reason. A failed row keeps the file, so Try again sends the same file
 * without picking it again; a file refused for its size offers another file
 * instead, right beside the reason. Ready files are drawn by the list's own row, which
 * knows what GRIDGO read from them.
 */
export function UploadRow({
  name,
  progress,
  error,
  image = false,
  preparing = false,
  divided = false,
  onRetry,
  onReplace,
  onRemove,
}: {
  name: string;
  /** 0–1 while sending; null when the platform gives no total. */
  progress: number | null;
  /** Set once the upload failed: the sentence to show. */
  error: string | null;
  /** A photo rather than a document, for the icon. */
  image?: boolean;
  preparing?: boolean;
  divided?: boolean;
  /** Send the same file again. Omitted where the file was not kept, or sending it again cannot help. */
  onRetry?: () => void;
  /** Pick another file in this one's place: offered where Try again is not. */
  onReplace?: () => void;
  /** Stop sending, or drop a failed row. */
  onRemove: () => void;
}) {
  const colors = useThemeColors();
  const stage = uploadStage(progress, preparing);
  const slow = useSlowCheck(!error && stage === "checking");
  const Icon = image ? ImageIcon : FileText;
  // Said aloud when the phase changes, never on every percent; the error is an alert of its own.
  useAnnouncePhase(error ? null : stage === "sending" ? uploadPhaseWords("sending") : uploadStageLine(stage, progress, { slow }));
  return (
    <View
      className={
        divided
          ? "flex-row items-center gap-3 border-t border-outline-subtle py-2 pl-4"
          : "flex-row items-center gap-3 py-2 pl-4"
      }
    >
      <View className="h-10 w-10 items-center justify-center rounded-md bg-surface-variant">
        {error ? (
          <CircleAlert size={20} color={colors.error} strokeWidth={2} accessibilityLabel="Not added" />
        ) : (
          <Icon size={20} color={colors.textMuted} strokeWidth={2} aria-hidden />
        )}
      </View>
      <View className="min-w-0 flex-1 gap-1">
        <Text className="text-body font-medium text-text-primary" numberOfLines={1}>
          {name}
        </Text>
        {error ? (
          <>
            {/* The whole reason, never cut off: it carries the two sizes. */}
            <Text className="text-caption text-error" accessibilityRole="alert">
              {error}
            </Text>
            {onReplace ? (
              <Pressable
                onPress={onReplace}
                accessibilityRole="button"
                accessibilityLabel={`Choose another file instead of ${name}`}
                className="min-h-11 justify-center self-start"
              >
                <Text className="text-caption font-medium text-text-primary underline">Choose another file</Text>
              </Pressable>
            ) : null}
          </>
        ) : (
          <>
            <Text className="text-caption text-text-muted" numberOfLines={1}>
              {uploadStageLine(stage, progress, { slow })}
            </Text>
            <UploadBar stage={stage} progress={progress} />
          </>
        )}
      </View>
      {error && onRetry ? (
        <Pressable
          onPress={onRetry}
          accessibilityRole="button"
          accessibilityLabel={`Try sending ${name} again`}
          className="gg-touch flex-row items-center justify-center gap-1 px-1"
        >
          <RotateCw size={16} color={colors.textPrimary} strokeWidth={2} aria-hidden />
          <Text className="text-caption font-medium text-text-primary">Try again</Text>
        </Pressable>
      ) : null}
      <Pressable
        onPress={onRemove}
        accessibilityRole="button"
        accessibilityLabel={error ? `Remove ${name}` : `Stop sending ${name}`}
        className="gg-touch items-center justify-center"
      >
        <X size={18} color={colors.textMuted} strokeWidth={2} aria-hidden />
      </Pressable>
    </View>
  );
}
