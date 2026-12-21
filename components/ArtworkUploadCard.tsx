import { PrintSticker } from "@/components/PrintSticker";
import { FileText, Upload } from "lucide-react-native";
import { Text, View } from "react-native";
import { Pressable } from "@/components/Pressable";

import { SecondaryButton } from "@/components/SecondaryButton";
import { StatusChip } from "@/components/StatusChip";
import { UploadBar, useAnnouncePhase, useSlowCheck } from "@/components/upload/UploadBar";
import { useThemeColors } from "@/hooks/useTheme";
import type { AcceptedFormat } from "@/lib/api";
import {
  WORD_TO_PDF_STEPS,
  acceptedFormatNames,
  showsWordToPdfSteps,
  uploadSizeLine,
  wordFormatNote,
} from "@/lib/artworkFormats";
import { uploadLimitLine } from "@/lib/listing";
import { SLOW_CHECK_LINE, uploadPhaseWords } from "@/lib/upload/policy";
import { ARTWORK_LIMIT_LABEL } from "@/lib/upload/limits";
import {
  ARTWORK_ACCEPTED,
  artworkChip,
  artworkStatusLine,
  isArtworkBusy,
  isWordDocument,
  type ArtworkUploadState,
} from "@/lib/artworkUpload";
import {
  ARTWORK_REVIEW_NOTE,
  THIN_FILE_NOTE,
  describeArtworkFile,
} from "@/lib/requestValidation";

type Props = {
  state: ArtworkUploadState;
  onPick: () => void;
  onRetry: () => void;
  onCancel: () => void;
  /** Hidden on read-only surfaces such as the review step. */
  readOnly?: boolean;
  /** A quote may use a sketch or photo instead of print-ready artwork. */
  reference?: boolean;
  /**
   * `primary` when choosing a file is the one thing the screen is for.
   *
   * The artwork screen has nothing else a client can do until a file lands, so
   * there the empty card carries the screen's yellow and the card itself is the
   * button. Inside a longer form — the request stepper, a QA correction — the
   * card is one field among several and stays quiet.
   */
  emphasis?: "primary" | "quiet";
  /**
   * The file types this listing takes. Listed on the empty card, so a client
   * knows before the picker opens; omitted where no listing narrows it.
   */
  formats?: AcceptedFormat[];
  /** The product's name, for the Word note ("Flyers does not take Word files"). */
  productName?: string;
};

/**
 * The real state of one artwork file.
 *
 * Progress is honest: the bar filling means the bytes left the phone, and the
 * card says so in words until the server confirms it holds the file. Nothing
 * here ever shows a tick before that.
 *
 * An empty card is a button. It used to be a paragraph explaining what to send
 * with no way to send it — the only control on the screen was a yellow
 * "Go to checkout" that stayed disabled until a file appeared, which is a
 * screen asking for something and offering no way to give it. So the empty
 * card takes the tap itself, and the yellow goes back to the checkout button
 * the moment the file is on the line.
 */
export function ArtworkUploadCard({
  state,
  onPick,
  onRetry,
  onCancel,
  readOnly,
  reference = false,
  emphasis = "quiet",
  formats,
  productName = "This item",
}: Props) {
  const colors = useThemeColors();
  const chip = artworkChip(state);
  const busy = isArtworkBusy(state);
  const listed = formats?.length ? formats : null;
  const wordNote = listed ? wordFormatNote(productName, listed) : null;
  const acceptLine = listed ? uploadLimitLine(listed) : `${ARTWORK_ACCEPTED}, up to ${ARTWORK_LIMIT_LABEL}`;
  // Refused on this phone for its type: nothing was sent, so only another file helps.
  const refused = state.phase === "failed" && state.refusal === "format";
  const pdfSteps = refused && listed != null && showsWordToPdfSteps(listed, state.fileName, state.refusedMimeType);
  const wordFile = isWordDocument(state.contentType, state.fileName);
  const facts = describeArtworkFile({
    originalFilename: state.fileName || null,
    detectedContentType: state.contentType,
    size: state.size,
  });
  // The byte count is a proxy: a file small enough to be a screen export.
  const thinFile = facts.some((fact) => fact.id === "size" && fact.tone === "warn");
  const showFacts = !refused && (facts.length > 0 || thinFile);

  // Empty and idle is the only state where tapping the card has one obvious
  // meaning. Once a file is on it the card is a report with its own controls,
  // and mid-transfer the only sensible action is Cancel.
  const pickable = !readOnly && !busy && state.phase === "empty";
  const slowCheck = useSlowCheck(state.phase === "saving");
  const statusLine = slowCheck ? SLOW_CHECK_LINE : artworkStatusLine(state);
  // Said aloud when the phase changes, never on every percent.
  useAnnouncePhase(state.phase === "empty" ? null : state.phase === "sending" ? uploadPhaseWords("sending") : statusLine);

  if (reference && pickable) {
    return (
      <Pressable
        onPress={onPick}
        accessibilityRole="button"
        accessibilityLabel="Choose your artwork file"
        accessibilityHint={acceptLine}
        className="gg-card gg-touch flex-row items-center gap-3"
        style={({ pressed }) => (pressed ? { opacity: 0.7 } : undefined)}
      >
        <PrintSticker name="photo" size={36} />
        <View className="min-w-0 flex-1 gap-1">
          <Text className="text-body-lg font-bold text-text-primary">Add artwork or a reference</Text>
          <Text className="text-caption text-text-secondary">{acceptLine}</Text>
        </View>
        <Upload size={20} color={colors.textPrimary} aria-hidden />
      </Pressable>
    );
  }

  const body = (
    <>
      <View className="flex-row items-start justify-between gap-3">
        <Text className="text-h3 text-text-primary">Artwork</Text>
        <StatusChip tone={chip.tone} label={chip.label} icon={chip.icon} />
      </View>

      {state.phase === "empty" && listed ? (
        <AcceptedFiles formats={listed} note={wordNote} />
      ) : state.phase === "empty" ? (
        <Text className="text-body text-text-secondary">
          Send the file you want printed — {acceptLine}.
        </Text>
      ) : (
        <View className="gap-2">
          {/* A Word file is named, never drawn: nothing on the phone lays one out. */}
          {wordFile ? (
            <View className="flex-row items-center gap-2">
              <FileText size={20} color={colors.textSecondary} strokeWidth={2} accessibilityLabel="Word document" />
              <Text className="min-w-0 flex-1 text-body-lg text-text-primary" numberOfLines={2}>
                {state.fileName}
              </Text>
            </View>
          ) : (
            <Text className="text-body-lg text-text-primary" numberOfLines={2}>
              {state.fileName}
            </Text>
          )}
          <Text
            className={state.phase === "failed" ? "text-body text-error" : "text-body text-text-secondary"}
          >
            {statusLine}
          </Text>
        </View>
      )}

      {state.phase === "sending" || state.phase === "saving" ? (
        <UploadBar stage={state.phase === "saving" ? "checking" : "sending"} progress={state.progress} height="h-1.5" />
      ) : null}

      {pdfSteps ? <WordToPdfSteps /> : null}

      {showFacts ? (
        <View className="gg-panel gap-2">
          {facts.map((fact) => (
            <View key={fact.id} className="flex-row items-baseline justify-between gap-4">
              <Text className="text-caption text-text-muted">{fact.label}</Text>
              <Text
                className={
                  fact.tone === "warn"
                    ? "shrink text-body text-warning"
                    : "shrink text-body text-text-primary"
                }
                numberOfLines={1}
              >
                {fact.value}
              </Text>
            </View>
          ))}
          {thinFile ? <Text className="text-caption text-warning">{THIN_FILE_NOTE}</Text> : null}
        </View>
      ) : null}

      {pickable ? (
        /*
          The card is the control, so this is the plate that says so rather
          than a second button inside a button. Yellow only where choosing a
          file is the screen's whole job — see `emphasis`.
        */
        <View
          className={
            emphasis === "primary"
              ? "flex-row items-center justify-center gap-2 rounded-field bg-action-yellow px-4 py-3"
              : "flex-row items-center justify-center gap-2 rounded-field border border-outline bg-surface-variant px-4 py-3"
          }
        >
          <Upload
            size={16}
            color={emphasis === "primary" ? colors.actionYellowOn : colors.textPrimary}
            strokeWidth={2.5}
            aria-hidden
          />
          <Text
            className={
              emphasis === "primary"
                ? "text-button text-action-yellow-on"
                : "text-button text-text-primary"
            }
          >
            Choose a file
          </Text>
        </View>
      ) : null}

      {!readOnly && !pickable ? (
        <View className="gap-3">
          {busy ? (
            <SecondaryButton label="Cancel upload" onPress={onCancel} />
          ) : refused || (state.phase === "failed" && (state.refusal === "size" || state.fileCheck?.status === "failed")) ? (
            // The same bytes would meet the same refusal: only a new export helps.
            <SecondaryButton label="Choose a different file" onPress={onPick} />
          ) : state.phase === "failed" ? (
            <>
              <SecondaryButton label="Try that file again" onPress={onRetry} />
              <SecondaryButton label="Choose a different file" onPress={onPick} />
            </>
          ) : (
            <SecondaryButton label="Replace file" onPress={onPick} />
          )}
        </View>
      ) : null}

      {state.phase === "stored" || state.phase === "attached" ? (
        <Text className="text-caption text-text-muted">{ARTWORK_REVIEW_NOTE}</Text>
      ) : null}
    </>
  );

  if (!pickable) {
    return <View className="gg-card gap-4">{body}</View>;
  }

  return (
    <Pressable
      onPress={onPick}
      accessibilityRole="button"
      accessibilityLabel="Choose your artwork file"
      accessibilityHint={wordNote ? `${acceptLine}. ${wordNote}` : acceptLine}
      className="gg-card gg-touch gap-4"
      style={({ pressed }) => (pressed ? { opacity: 0.9 } : undefined)}
    >
      {body}
    </Pressable>
  );
}

/**
 * What the listing takes, before anything is picked: the shop's own format
 * names, the size limits, and one line about Word files.
 *
 * Plain filled tags rather than outlined chips — outlined chips read as
 * filters to tap, and these are facts. The card around them is the button.
 */
export function AcceptedFiles({ formats, note }: { formats: AcceptedFormat[]; note: string | null }) {
  const colors = useThemeColors();
  return (
    <View className="gap-3">
      <View className="flex-row flex-wrap items-center gap-2">
        <Text className="text-caption text-text-secondary">Accepted files</Text>
        <View className="max-w-full flex-row flex-wrap gap-2">
          {acceptedFormatNames(formats).map((name) => (
            <View key={name} className="rounded-pill bg-surface-variant px-3 py-1">
              <Text className="text-caption font-medium text-text-primary">{name}</Text>
            </View>
          ))}
        </View>
        <Text className="text-caption text-text-muted">{uploadSizeLine(formats)}</Text>
      </View>
      {note ? (
        <View className="flex-row items-start gap-2">
          <View className="pt-0.5">
            <FileText size={14} color={colors.textSecondary} strokeWidth={2} aria-hidden />
          </View>
          <Text className="min-w-0 flex-1 text-caption text-text-secondary">{note}</Text>
        </View>
      ) : null}
    </View>
  );
}

/** The fix for a Word file on a product that takes PDF. A real sequence, so numbered. */
function WordToPdfSteps() {
  return (
    <View className="gg-panel gap-2" accessible accessibilityLabel={`Save it as a PDF. ${WORD_TO_PDF_STEPS.join(" ")}`}>
      <Text className="text-body font-medium text-text-primary">Save it as a PDF</Text>
      {WORD_TO_PDF_STEPS.map((step, index) => (
        <View key={step} className="flex-row items-start gap-2">
          <Text className="w-4 text-caption font-medium text-text-muted">{index + 1}</Text>
          <Text className="min-w-0 flex-1 text-caption text-text-secondary">{step}</Text>
        </View>
      ))}
    </View>
  );
}
