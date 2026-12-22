import { useRouter } from "expo-router";
import { CircleAlert, CircleCheck, FolderOpen, Link2, Smartphone, Undo2, X } from "lucide-react-native";
import { useEffect, useRef, useState } from "react";
import { Pressable, Text, useWindowDimensions, View } from "react-native";

import { A3PaperAsk } from "@/components/express/A3PaperAsk";
import { ExpressLinkField, ExpressLinkRow } from "@/components/express/ExpressLinks";
import { GroupOrderCard } from "@/components/express/GroupOrderCard";
import { DropOffSwitchNotice, PaperCopyEntryButton, PaperOriginalCard } from "@/components/express/PaperOriginalCard";
import { PrintSticker } from "@/components/PrintSticker";
import { GuideTarget } from "@/components/GuideTarget";
import { UploadRow } from "@/components/upload/UploadRow";
import { useScreenReader } from "@/hooks/useScreenReader";
import { useThemeColors } from "@/hooks/useTheme";
import type { StoredFile } from "@/lib/api";
import {
  EXPRESS_DOCUMENT_TYPES,
  EXPRESS_MAX_FILES,
  expressFileProblem,
  fileA3Kind,
  filePageCount,
  filePaperName,
} from "@/lib/express";
import { a3PaperVariants } from "@/lib/expressA3";
import { EXPRESS_LINK_HINT, EXPRESS_LINK_NEEDS_FILE, EXPRESS_MAX_LINKS, expressLinksOffered } from "@/lib/expressDesignLinks";
import { planFilesLine } from "@/lib/planExpress";
import { formatStorage } from "@/lib/myFiles";
import { androidPicker, discardPickerCopy, PICK_READ_ERROR, pickForAttempt } from "@/lib/expressPicker";
import { filesDraft } from "@/lib/pickerResume";
import { usePickerResume } from "@/store/pickerResume";
import { liveGeneration } from "@/lib/live";
import { FILE_PICKER_NEEDS_REBUILD, getDocumentPickerNative } from "@/lib/nativeModules";
import { measureFileSize } from "@/lib/upload/fileSize";
import { activeExpressUploads, cancelFromPriceReads, fromKey, previewsSettled, removedFileUndoMs, useExpress } from "@/store/express";
import { scanCopyOn } from "@/lib/scanCopy";
import { usePlatformSettings } from "@/store/platformSettings";

function FileRow({ file, divided, offersA3 }: { file: StoredFile; divided: boolean; offersA3: boolean }) {
  const colors = useThemeColors();
  const prints = useExpress((state) => state.prints);
  const place = useExpress((state) => state.place);
  const fulfilment = useExpress((state) => state.fulfilment);
  const fromPrices = useExpress((state) => state.fromPrices);
  const print = prints.find((row) => row.fileId === file.fileId);
  const problem = expressFileProblem(file);
  const { width, fontScale } = useWindowDimensions();
  const compact = width / fontScale < 300;
  const pages = filePageCount(file);
  const paper = filePaperName(file.detected);
  const image = file.detectedContentType.startsWith("image/");
  const facts = [pages ? `${pages} ${pages === 1 ? "page" : "pages"}` : null, paper, formatStorage(file.size)]
    .filter(Boolean)
    .join(" · ");
  const ask =
    !problem && offersA3 && print?.product === "documents" && fileA3Kind(file.detected) != null
      ? a3PaperVariants(prints, file.fileId)
      : null;
  const where = { place, fulfilment };
  return (
    <View className={divided ? "border-t border-outline-subtle" : undefined}>
      <View className="flex-row items-center gap-3 py-2 pl-4">
        {compact ? null : <PrintSticker name={image ? "photo" : "document"} size={38} />}
        <View className="min-w-0 flex-1">
          <Text className="text-body font-medium text-text-primary">
            {file.originalFilename}
          </Text>
          <Text className={problem ? "text-caption text-error" : "text-caption text-text-secondary"}>
            {problem ?? facts}
          </Text>
        </View>
        {problem ? (
          <CircleAlert size={20} color={colors.error} strokeWidth={2} accessibilityLabel="Cannot print" />
        ) : (
          <CircleCheck size={20} color={colors.success} strokeWidth={2} accessibilityLabel="Ready" />
        )}
        <Pressable
          onPress={() => useExpress.getState().removeFile(file.fileId)}
          accessibilityRole="button"
          accessibilityLabel={`Remove ${file.originalFilename}`}
          className="gg-touch items-center justify-center"
        >
          <X size={18} color={colors.textMuted} strokeWidth={2} aria-hidden />
        </Pressable>
      </View>
      {ask && print ? (
        <View className="px-4 pb-3 pt-1">
          <A3PaperAsk
            file={file}
            print={print}
            a3Price={fromPrices[fromKey(ask.a3, where)]}
            a4Price={fromPrices[fromKey(ask.a4, where)]}
            surface="card"
          />
        </View>
      ) : null}
    </View>
  );
}

/**
 * "Removed menu.pdf" with Undo, for a few seconds after a file's X is tapped.
 *
 * The X sits beside every row and takes the file's copies, pages and paper
 * with it, so one stray tap used to mean choosing the file and setting it up
 * again. The offer ends by itself; nothing was deleted from GRIDGO either way.
 */
function RemovedFileNotice() {
  const colors = useThemeColors();
  const screenReader = useScreenReader();
  const duration = removedFileUndoMs(screenReader);
  const removed = useExpress((state) => state.removed);
  const fileId = removed?.file.fileId ?? null;
  const at = removed?.at ?? null;
  useEffect(() => {
    if (!fileId || at == null) return;
    // Counted from the tap, so coming back to this step never restarts it.
    // Screen-reader users get longer to hear the notice and reach Undo.
    const timer = setTimeout(
      () => useExpress.getState().forgetRemoved(fileId),
      Math.max(0, at + duration - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [fileId, at, duration]);
  if (!removed) return null;
  const name = removed.file.originalFilename;
  return (
    <View className="flex-row items-center gap-2 rounded-card border border-outline bg-surface-variant pl-4 pr-1">
      <Text className="min-w-0 flex-1 text-body text-text-secondary" numberOfLines={1} accessibilityLiveRegion="polite">
        Removed {name}
      </Text>
      <Pressable
        onPress={() => useExpress.getState().undoRemove()}
        accessibilityRole="button"
        accessibilityLabel={`Undo removing ${name}`}
        className="gg-touch flex-row items-center justify-center gap-1 px-3"
      >
        <Undo2 size={16} color={colors.textPrimary} strokeWidth={2} aria-hidden />
        <Text className="text-button text-text-primary">Undo</Text>
      </Pressable>
    </View>
  );
}

function AddButton({
  icon: Icon,
  label,
  onPress,
  disabled,
  fill = true,
  primary = false,
}: {
  icon: typeof Smartphone;
  label: string;
  onPress: () => void;
  disabled: boolean;
  /** Off when a wrapper already takes the row's share. */
  fill?: boolean;
  /** The step's one yellow button: where to start while nothing is added yet. */
  primary?: boolean;
}) {
  const colors = useThemeColors();
  const look = primary ? "gg-btn-primary" : "gg-btn-secondary";
  // Yellow carries black type in both themes; a neutral button follows the theme.
  const ink = primary ? colors.actionYellowOn : colors.textPrimary;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      className={[disabled ? `${look} gg-disabled` : look, "h-auto min-h-11 py-2", fill ? "basis-32 grow" : ""].join(" ")}
    >
      <Icon size={18} color={ink} strokeWidth={2} aria-hidden />
      <Text className="shrink text-center text-button" style={{ color: ink }}>{label}</Text>
    </Pressable>
  );
}

/** Step one: the documents. Each shows what GRIDGO read from it before anything is priced. */
export function FilesStep({ focused = true }: { focused?: boolean }) {
  const router = useRouter();
  const files = useExpress((state) => state.files);
  const uploads = useExpress((state) => state.uploads);
  const prints = useExpress((state) => state.prints);
  const place = useExpress((state) => state.place);
  const fulfilment = useExpress((state) => state.fulfilment);
  const printVersion = useExpress((state) => state.printVersion);
  const previews = useExpress((state) => state.previews);
  const offersA3 = useExpress((state) => !state.group && !state.sample && state.whoPrints !== "off");
  const [pickError, setPickError] = useState<string | null>(null);
  const full = files.length + uploads.length >= EXPRESS_MAX_FILES;
  const filesReady = files.length > 0 && uploads.length === 0 && files.every((file) => !expressFileProblem(file));
  const prepared = previewsSettled({ previews, printVersion }, prints);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  // Read near-you A3 and A4 totals for any A3 document once the opening preview settles.
  useEffect(() => {
    if (!focused || !offersA3 || !filesReady || !prepared || !place) return;
    const a3Files = files.filter((file) => {
      const print = prints.find((row) => row.fileId === file.fileId);
      return print?.product === "documents" && fileA3Kind(file.detected) != null;
    });
    if (!a3Files.length) return;
    const store = useExpress.getState();
    for (const file of a3Files) {
      const variants = a3PaperVariants(prints, file.fileId);
      void store.loadFromPrice(variants.a4);
      void store.loadFromPrice(variants.a3);
    }
    return () => cancelFromPriceReads();
  }, [focused, offersA3, filesReady, prepared, files, prints, place, fulfilment]);

  const pickFromPhone = async () => {
    if (useExpress.getState().sample) return;
    setPickError(null);
    const android = androidPicker();
    const picker = android ? null : getDocumentPickerNative();
    if (!picker && !android) {
      setPickError(FILE_PICKER_NEEDS_REBUILD);
      return;
    }
    // A pick belongs to the account, the screen and the draft it was opened
    // from: one that answers after a sign-out, leaving, or a new draft is
    // dropped rather than uploaded into someone else's (gridgo-client#548).
    const owner = liveGeneration();
    const draft = useExpress.getState().draftId;
    const live = () => mounted.current && liveGeneration() === owner && useExpress.getState().draftId === draft;
    const resume = usePickerResume.getState();
    const attempt = android
      ? await resume.begin({ kind: "express_files", draft: filesDraft(useExpress.getState()), pending: activeExpressUploads() })
      : null;
    if (android && !attempt) return;
    try {
      if (!live()) return;
      if (attempt) resume.launched(attempt);
      const result = android && attempt
        ? await pickForAttempt(android, attempt, EXPRESS_DOCUMENT_TYPES, Math.max(1, EXPRESS_MAX_FILES - files.length - uploads.length))
        : await picker!.getDocumentAsync({ type: EXPRESS_DOCUMENT_TYPES, multiple: true, copyToCacheDirectory: true });
      if (result.canceled) return;
      for (const asset of result.assets ?? []) {
        if (!asset?.uri) continue;
        const file = "file" in asset ? (asset as { file?: Blob }).file : undefined;
        // Weighed before sending, so a file over Express's limit is said at once.
        const size = await measureFileSize({ uri: asset.uri, size: asset.size, file });
        if (!live()) {
          discardPickerCopy(asset.uri);
          continue;
        }
        useExpress.getState().upload({ uri: asset.uri, name: asset.name, mimeType: asset.mimeType ?? null, file, size });
      }
    } catch (error) {
      if (live()) setPickError(error instanceof Error && error.message === PICK_READ_ERROR ? PICK_READ_ERROR : "The picker did not open. Try again.");
    } finally {
      if (attempt) void resume.settled(attempt);
    }
  };

  const links = useExpress((state) => state.links);
  const linkOpen = useExpress((state) => state.linkOpen);
  const paperOriginal = useExpress((state) => state.paperOriginal);
  // A group's files and the guide's sample carry no links; an older GRIDGO would drop them unsaid.
  const ownOrder = useExpress((state) => !state.group && !state.sample);
  const settings = usePlatformSettings((state) => state.settings);
  const scanCopyEnabled = ownOrder && scanCopyOn(settings);
  const hasPaperOriginal = scanCopyEnabled && paperOriginal != null;
  // A priced A3 or plans draft keeps its links too; only an Ask price request
  // goes without them, and its card says so where the client asks.
  const linksOffered = ownOrder && expressLinksOffered(settings);
  const shownLinks = linksOffered ? links : [];
  const empty = files.length === 0 && uploads.length === 0 && shownLinks.length === 0;
  const plan = useExpress((state) => state.planPreset);
  const hint = full
    ? `Up to ${EXPRESS_MAX_FILES} files per order.`
    : !linksOffered
      ? "From Drive or Canva? Download it first, then add it here."
      : shownLinks.length && !files.length && !uploads.length
        ? EXPRESS_LINK_NEEDS_FILE
        : EXPRESS_LINK_HINT;

  if (hasPaperOriginal) {
    return (
      <View className="gap-3">
        <DropOffSwitchNotice scheduledDate={paperOriginal.scheduledDate} />
        <PaperOriginalCard paperOriginal={paperOriginal} />
        <View className="flex-row flex-wrap gap-2">
          <AddButton icon={Smartphone} label="This phone" onPress={() => undefined} disabled />
          <AddButton icon={FolderOpen} label="My files" onPress={() => undefined} disabled />
        </View>
        <AddButton icon={Link2} label="Paste a link" onPress={() => undefined} disabled fill={false} />
        <Text className="text-caption text-text-muted">
          A paper original can&apos;t be mixed with uploaded files in one order.
        </Text>
      </View>
    );
  }

  return (
    <View className="gap-3">
      {empty ? (
        // The panel is the biggest thing on an empty step, so it opens the
        // phone's files itself: what nearly everyone came here to do.
        <Pressable
          onPress={() => void pickFromPhone()}
          accessibilityRole="button"
          accessibilityLabel={plan ? "Add your plans from this phone" : "Add your documents from this phone"}
          className="items-center gap-2 rounded-card bg-surface px-5 py-6"
        >
          <PrintSticker name="folder" size={68} />
          <Text className="text-center text-h3 font-bold text-text-primary">{plan ? "Add your plans" : "Add your documents"}</Text>
          <Text className="text-center text-body text-text-secondary">
            {plan ? planFilesLine(plan) : "PDF, Word or photos, up to 64 MB each. We count the pages."}
          </Text>
        </Pressable>
      ) : (
        <View className="gg-card-flush">
          {files.map((file, index) => (
            <FileRow key={file.fileId} file={file} divided={index > 0} offersA3={offersA3} />
          ))}
          {shownLinks.map((link, index) => (
            <ExpressLinkRow key={link.url} link={link} divided={files.length + index > 0} />
          ))}
          {uploads.map((upload, index) => (
            <UploadRow
              key={upload.key}
              name={upload.name}
              progress={upload.progress}
              error={upload.error}
              image={/\.(jpe?g|png)$/i.test(upload.name)}
              divided={files.length + shownLinks.length + index > 0}
              onRetry={upload.refused ? undefined : () => useExpress.getState().retryUpload(upload.key)}
              onReplace={
                upload.refused
                  ? () => {
                      useExpress.getState().dismissUpload(upload.key);
                      void pickFromPhone();
                    }
                  : undefined
              }
              onRemove={() => useExpress.getState().dismissUpload(upload.key)}
            />
          ))}
        </View>
      )}
      <RemovedFileNotice />

      <View className="flex-row flex-wrap gap-2">
        <GuideTarget step="express.upload" className="basis-32 grow">
          {/* Yellow until something is added; when Scan & Copy is on, the entry card below holds the yellow accent. */}
          <AddButton icon={Smartphone} label="This phone" onPress={() => void pickFromPhone()} disabled={full} fill={false} primary={empty && !scanCopyEnabled} />
        </GuideTarget>
        <AddButton
          icon={FolderOpen}
          label="My files"
          onPress={() => router.push({ pathname: "/my-files", params: { for: "express" } })}
          disabled={full}
        />
      </View>
      {linksOffered ? (
        linkOpen ? (
          <ExpressLinkField />
        ) : (
          <AddButton
            icon={Link2}
            label="Paste a link"
            onPress={() => useExpress.getState().setLinkOpen(true)}
            disabled={links.length >= EXPRESS_MAX_LINKS}
            fill={false}
          />
        )
      ) : null}
      {pickError ? (
        <Text className="text-caption text-error" accessibilityRole="alert">
          {pickError}
        </Text>
      ) : (ownOrder || empty || full) ? (
        <Text className="text-caption text-text-muted">{hint}</Text>
      ) : null}
      {scanCopyEnabled ? (
        <PaperCopyEntryButton
          disabled={!empty}
          onPress={() => useExpress.getState().addPaperOriginal(plan ? "a1" : "a4")}
        />
      ) : null}
      {/* A group order prints documents; a plan card's order is the client's own. */}
      {plan ? null : <GroupOrderCard />}
    </View>
  );
}
