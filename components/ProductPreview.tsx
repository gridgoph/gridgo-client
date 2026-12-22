import { Image } from "expo-image";
import { CircleAlert, FileText, ImageOff, Info } from "lucide-react-native";
import { useState, type ReactNode } from "react";
import { Pressable, Text, View } from "react-native";

import { physicalSizeMilli } from "@/lib/printSize";
import { ShirtTemplate } from "@/components/icons/ShirtTemplate";
import { SecondaryButton } from "@/components/SecondaryButton";
import { SkeletonBlock } from "@/components/Skeleton";
import { useArtworkImage } from "@/hooks/useArtworkImage";
import { useThemeColors } from "@/hooks/useTheme";
import { PREVIEW_TOO_LARGE, previewPageLine, previewTooLarge } from "@/lib/artworkPreview";
import { isWordDocument } from "@/lib/artworkUpload";
import {
  MOCKUP_LABEL,
  previewRatio,
  templateForFamily,
  templateForSubcategory,
  templateLabel,
  type PreviewTemplate,
} from "@/lib/productPreview";

type Props = {
  family?: string | null;
  /**
   * A shop listing's platform subcategory. Wins over `family` when present,
   * because a listing has no catalog family to read a template from.
   */
  subcategoryCode?: string | null;
  artworkName?: string | null;
  productName?: string | null;
  size?: string | null;
  printSize?: { width: number; height: number } | null;
  /** Stored artwork. Its picture (an image, or page 1 of a PDF) is composited into the template. */
  artworkFileId?: string | null;
};

/**
 * The artwork, seen as the product, before the client commits to printing it.
 *
 * An image is composited into the template for its family, and so is page 1
 * of a PDF, from the picture GRIDGO renders of it (gridgo-api#232). A Word
 * file has no picture yet: the template names the file and GRIDGO's own words
 * say so. A preview that does not load keeps the product's shape, marks it as
 * failed, and says why with a Retry — it never leaves an empty frame that
 * reads as "still loading". Every render carries the mockup label.
 */
export function ProductPreview({
  family,
  subcategoryCode,
  artworkName,
  productName,
  size,
  printSize,
  artworkFileId,
}: Props) {
  const template = subcategoryCode
    ? templateForSubcategory(subcategoryCode)
    : templateForFamily(family);
  const { view, file, contentType, markUnrenderable, retry, retryBlocked, openFile, opening, openError } = useArtworkImage(artworkFileId);
  const name = artworkName?.trim() || file?.originalFilename || "No artwork yet";

  const [loaded, setLoaded] = useState<{ id: string; ratio: number } | null>(null);
  const [original, setOriginal] = useState<string | null>(null);
  const dimensions = printSize ?? physicalSizeMilli(size ?? "", { subcategoryCode });
  const detected = file?.detected;
  const sourceRatio = loaded && loaded.id === artworkFileId ? loaded.ratio
    : detected?.pixelWidth && detected.pixelHeight ? detected.pixelWidth / detected.pixelHeight : null;
  const canCompare = view.kind === "image" && (template === "tshirt" || !!dimensions);
  const showingFile = canCompare && original === artworkFileId;
  const ratio = previewRatio(template, showingFile ? null : dimensions, sourceRatio);

  let artwork: ReactNode;
  if (!artworkFileId) artwork = <FileFace name={name} />;
  else if (view.kind === "loading") {
    artwork = (
      <View className="h-full w-full" accessible accessibilityLabel="Loading the preview">
        <SkeletonBlock className="h-full w-full" />
      </View>
    );
  } else if (view.kind === "image") {
    artwork = (
      <Image
        source={{ uri: view.uri }}
        style={{ width: "100%", height: "100%" }}
        contentFit="contain"
        recyclingKey={artworkFileId}
        onLoad={({ source }) => {
          if (source.width && source.height) setLoaded({ id: artworkFileId, ratio: source.width / source.height });
        }}
        cachePolicy="none"
        transition={0}
        onError={markUnrenderable}
        accessibilityLabel={`${showingFile ? "Artwork" : "Mockup"} of ${name}${view.page ? ", page 1" : ""}`}
      />
    );
  } else if (view.kind === "failed") artwork = <FailedFace name={name} />;
  else artwork = <FileFace name={name} word={view.kind === "word" || isWordDocument(contentType)} />;

  const pageLine = view.kind === "image" && view.page ? previewPageLine(file) : null;

  return (
    <View className="gg-card-flush">
      <View className="gap-3 p-3">
        <View className="flex-row flex-wrap items-center justify-between gap-2">
          <Text className="shrink text-body font-bold text-text-primary">
            {productName || templateLabel(template)} preview
          </Text>
          {size ? <Text className="text-caption font-medium text-text-secondary">{size}</Text> : null}
        </View>
        {canCompare ? (
          <View accessibilityRole="tablist" className="flex-row gap-1 rounded-field bg-surface-variant p-1">
            {["Mockup", "Artwork"].map((label, index) => {
              const selected = showingFile === (index === 1);
              return (
                <Pressable
                  key={label}
                  accessibilityRole="tab"
                  accessibilityState={{ selected }}
                  accessibilityLabel={label}
                  onPress={() => setOriginal(index === 1 ? artworkFileId ?? null : null)}
                  className={selected ? "gg-touch flex-1 items-center justify-center rounded-field bg-accent" : "gg-touch flex-1 items-center justify-center rounded-field active:opacity-60"}
                >
                  <Text className={selected ? "text-body font-bold text-accent-on" : "text-body text-text-secondary"}>{label}</Text>
                </Pressable>
              );
            })}
          </View>
        ) : null}
        <View className="items-center justify-center rounded-field bg-surface-variant p-4">
          <TemplateFrame template={showingFile ? "generic" : template} ratio={ratio} image={view.kind === "image"}>
            {artwork}
          </TemplateFrame>
        </View>
        <Text className="text-center text-caption text-text-secondary">{MOCKUP_LABEL}</Text>
        {pageLine ? <Text className="text-center text-caption text-text-muted">{pageLine}</Text> : null}
        {artworkFileId && view.kind === "failed" ? (
          <PreviewProblem message={view.failure.message} onRetry={retry} retryBlocked={retryBlocked} />
        ) : null}
        {artworkFileId && view.kind === "word" ? <WordNotice message={view.message} /> : null}
        {view.kind === "document" ? (
          <Text className="text-center text-caption text-text-muted">
            {file && previewTooLarge(file) ? PREVIEW_TOO_LARGE : "This attachment is a document. Open the original to inspect it."}
          </Text>
        ) : null}
        {artworkFileId ? (
          <View className="w-full">
            <SecondaryButton label={opening ? "Opening…" : "Open original file"} onPress={() => void openFile()} disabled={opening} />
          </View>
        ) : null}
        {openError ? <Text accessibilityRole="alert" className="text-body text-error">{openError}</Text> : null}
      </View>
    </View>
  );
}

/**
 * The failure, said where it can be acted on: what happened, why, and Retry.
 * Icon, title and the error outline carry it together, so it survives greyscale.
 */
function PreviewProblem({ message, onRetry, retryBlocked }: { message: string; onRetry: () => void; retryBlocked: boolean }) {
  const colors = useThemeColors();
  return (
    <View className="w-full gap-3 rounded-card border border-error bg-surface p-3">
      <View accessible accessibilityRole="alert" className="flex-row items-start gap-3">
        <CircleAlert size={18} color={colors.error} strokeWidth={2} aria-hidden />
        <View className="min-w-0 flex-1 gap-0.5">
          <Text className="text-body font-medium text-text-primary">Preview did not load</Text>
          <Text className="text-body text-text-secondary">{message}</Text>
        </View>
      </View>
      <SecondaryButton label={retryBlocked ? "Retry preview (wait a moment)" : "Retry preview"} onPress={onRetry} disabled={retryBlocked} />
    </View>
  );
}

/** A Word file is not a failure: it has no picture yet, and GRIDGO says so. */
function WordNotice({ message }: { message: string }) {
  const colors = useThemeColors();
  return (
    <View accessible className="w-full flex-row items-start gap-3 rounded-card border border-info bg-surface p-3">
      <Info size={18} color={colors.info} strokeWidth={2} aria-hidden />
      <View className="min-w-0 flex-1 gap-0.5">
        <Text className="text-body font-medium text-text-primary">{message}</Text>
        <Text className="text-body text-text-secondary">Your file is uploaded. Open it to check the layout before you go on.</Text>
      </View>
    </View>
  );
}

/**
 * The product's shape with its picture missing: a dashed error edge and a
 * broken-picture mark, so the frame reads as failed rather than still loading.
 */
function FailedFace({ name }: { name: string }) {
  const colors = useThemeColors();
  return (
    <View className="h-full w-full items-center justify-center gap-2 border border-dashed border-error bg-canvas px-3">
      <ImageOff size={28} color={colors.error} strokeWidth={1.75} aria-hidden />
      <Text className="text-center text-caption text-text-primary" numberOfLines={3}>
        {name}
      </Text>
    </View>
  );
}

/**
 * Fallback face: the file's name, set inside the product's shape. A Word file
 * also carries a document mark, so it reads as a document rather than a blank
 * sheet; it is never laid out here.
 */
function FileFace({ name, word = false }: { name: string; word?: boolean }) {
  const colors = useThemeColors();
  return (
    <View className="h-full w-full items-center justify-center gap-2 bg-canvas px-3">
      {word ? (
        <>
          <FileText size={32} color={colors.textSecondary} strokeWidth={1.75} aria-hidden />
          <Text className="text-caption text-text-muted">Word document</Text>
        </>
      ) : null}
      <Text className="text-center text-caption text-text-primary" numberOfLines={4}>
        {name}
      </Text>
    </View>
  );
}

function TemplateFrame({
  template,
  ratio,
  image,
  children,
}: {
  template: PreviewTemplate;
  ratio: number;
  image: boolean;
  children: ReactNode;
}) {
  if (template === "tshirt" && image) {
    return (
      <FittedFrame maxWidth={248} aspectRatio={240 / 224}>
        <ShirtTemplate />
        <View style={{ position: "absolute", left: "29%", top: "25%", width: "42%", height: "48%" }}>
          {children}
        </View>
      </FittedFrame>
    );
  }

  // Limit height on tall documents without stretching landscape artwork.
  // White paper remains visible even when the rest of the app is dark.
  const aspectRatio = image ? ratio : 1.45;
  return (
    <FittedFrame
      maxWidth={Math.min(440, 236 * aspectRatio)}
      aspectRatio={aspectRatio}
      testID="preview-sheet"
      className="overflow-hidden rounded-sm border border-outline bg-white"
    >
      {children}
    </FittedFrame>
  );
}

/**
 * A shape as wide as it may be. The limit and the shape sit on two views:
 * on one view a phone takes the height from the full width and only then
 * narrows it, which drew an A4 sheet as a long strip. A browser does not.
 */
function FittedFrame({
  maxWidth,
  aspectRatio,
  testID,
  className,
  children,
}: {
  maxWidth: number;
  aspectRatio: number;
  testID?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <View style={{ width: "100%", maxWidth }}>
      <View testID={testID} className={className} style={{ width: "100%", aspectRatio }}>
        {children}
      </View>
    </View>
  );
}
