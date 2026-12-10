import { useRouter } from "expo-router";
import { CircleAlert, CircleCheck, FileText, FolderOpen, Image as ImageIcon, Link2, Smartphone, X } from "lucide-react-native";
import { useEffect, useRef, useState } from "react";
import { Pressable, Text, View } from "react-native";

import { ExpressLinkField, ExpressLinkRow } from "@/components/express/ExpressLinks";
import { GroupOrderCard } from "@/components/express/GroupOrderCard";
import { GuideTarget } from "@/components/GuideTarget";
import { UploadRow } from "@/components/upload/UploadRow";
import { useThemeColors } from "@/hooks/useTheme";
import type { StoredFile } from "@/lib/api";
import { EXPRESS_DOCUMENT_TYPES, EXPRESS_MAX_FILES, expressFileProblem, filePageCount, filePaperName } from "@/lib/express";
import {
  EXPRESS_LINK_HINT,
  EXPRESS_LINK_LISTED_PRICE_ONLY,
  EXPRESS_LINK_NEEDS_FILE,
  EXPRESS_MAX_LINKS,
  expressLinksOffered,
} from "@/lib/expressDesignLinks";
import { usesShopPrices } from "@/lib/whoPrints";
import { planFilesLine } from "@/lib/planExpress";
import { formatStorage } from "@/lib/myFiles";
import { liveGeneration } from "@/lib/live";
import { FILE_PICKER_NEEDS_REBUILD, getDocumentPickerNative } from "@/lib/nativeModules";
import { measureFileSize } from "@/lib/upload/fileSize";
import { useExpress } from "@/store/express";
import { usePlatformSettings } from "@/store/platformSettings";

function FileRow({ file, divided }: { file: StoredFile; divided: boolean }) {
  const colors = useThemeColors();
  const problem = expressFileProblem(file);
  const pages = filePageCount(file);
  const paper = filePaperName(file.detected);
  const Icon = file.detectedContentType.startsWith("image/") ? ImageIcon : FileText;
  const facts = [pages ? `${pages} ${pages === 1 ? "page" : "pages"}` : null, paper, formatStorage(file.size)]
    .filter(Boolean)
    .join(" · ");
  return (
    <View className={divided ? "flex-row items-center gap-3 border-t border-outline-subtle py-2 pl-4" : "flex-row items-center gap-3 py-2 pl-4"}>
      <View className="h-10 w-10 items-center justify-center rounded-md bg-surface-variant">
        <Icon size={20} color={colors.textSecondary} strokeWidth={2} aria-hidden />
      </View>
      <View className="min-w-0 flex-1">
        <Text className="text-body font-medium text-text-primary" numberOfLines={1}>
          {file.originalFilename}
        </Text>
        <Text className={problem ? "text-caption text-error" : "text-caption text-text-muted"} numberOfLines={2}>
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
  );
}

function AddButton({
  icon: Icon,
  label,
  onPress,
  disabled,
  fill = true,
}: {
  icon: typeof Smartphone;
  label: string;
  onPress: () => void;
  disabled: boolean;
  /** Off when a wrapper already takes the row's share. */
  fill?: boolean;
}) {
  const colors = useThemeColors();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      className={[disabled ? "gg-btn-secondary gg-disabled" : "gg-btn-secondary", fill ? "flex-1" : ""].join(" ")}
    >
      <Icon size={18} color={colors.textPrimary} strokeWidth={2} aria-hidden />
      <Text className="text-button text-text-primary">{label}</Text>
    </Pressable>
  );
}

/** Step one: the documents. Each shows what GRIDGO read from it before anything is priced. */
export function FilesStep() {
  const router = useRouter();
  const colors = useThemeColors();
  const files = useExpress((state) => state.files);
  const uploads = useExpress((state) => state.uploads);
  const [pickError, setPickError] = useState<string | null>(null);
  const full = files.length + uploads.length >= EXPRESS_MAX_FILES;
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const pickFromPhone = async () => {
    setPickError(null);
    const picker = getDocumentPickerNative();
    if (!picker) {
      setPickError(FILE_PICKER_NEEDS_REBUILD);
      return;
    }
    // A pick belongs to the account, the screen and the draft it was opened
    // from: one that answers after a sign-out, leaving, or a new draft is
    // dropped rather than uploaded into someone else's (gridgo-client#548).
    const owner = liveGeneration();
    const draft = useExpress.getState().draftId;
    const live = () => mounted.current && liveGeneration() === owner && useExpress.getState().draftId === draft;
    try {
      const result = await picker.getDocumentAsync({ type: EXPRESS_DOCUMENT_TYPES, multiple: true, copyToCacheDirectory: true });
      if (result.canceled || !live()) return;
      for (const asset of result.assets ?? []) {
        if (!asset?.uri) continue;
        const file = "file" in asset ? (asset as { file?: Blob }).file : undefined;
        // Weighed before sending, so a file over Express's limit is said at once.
        const size = await measureFileSize({ uri: asset.uri, size: asset.size, file });
        if (!live()) return;
        useExpress.getState().upload({ uri: asset.uri, name: asset.name, mimeType: asset.mimeType ?? null, file, size });
      }
    } catch {
      if (live()) setPickError("The picker did not open. Try again.");
    }
  };

  const links = useExpress((state) => state.links);
  const linkOpen = useExpress((state) => state.linkOpen);
  // A group's files and the guide's sample carry no links; an older GRIDGO would drop them unsaid.
  const ownOrder = useExpress((state) => !state.group && !state.sample);
  const settings = usePlatformSettings((state) => state.settings);
  const prints = useExpress((state) => state.prints);
  const linksTaken = ownOrder && expressLinksOffered(settings);
  // A3 and plans go to the shop for a price, and a price request carries no link.
  const shopPriced = usesShopPrices(prints);
  const linksOffered = linksTaken && !shopPriced;
  const shownLinks = linksOffered ? links : [];
  const empty = files.length === 0 && uploads.length === 0 && shownLinks.length === 0;
  const plan = useExpress((state) => state.planPreset);
  const hint = full
    ? `Up to ${EXPRESS_MAX_FILES} files per order.`
    : linksTaken && shopPriced
      ? EXPRESS_LINK_LISTED_PRICE_ONLY
      : !linksOffered
      ? "From Drive or Canva? Download it first, then add it here."
      : shownLinks.length && !files.length && !uploads.length
        ? EXPRESS_LINK_NEEDS_FILE
        : EXPRESS_LINK_HINT;

  return (
    <View className="gap-3">
      {empty ? (
        <View className="items-center gap-2 rounded-card border border-dashed border-outline bg-surface px-6 py-10">
          <FileText size={36} color={colors.textMuted} strokeWidth={1.5} aria-hidden />
          <Text className="text-h3 font-bold text-text-primary">{plan ? "Add your plans" : "Add your documents"}</Text>
          <Text className="text-center text-body text-text-secondary">
            {plan ? planFilesLine(plan) : "PDF, Word or photos. We count the pages."}
          </Text>
        </View>
      ) : (
        <View className="gg-card-flush">
          {files.map((file, index) => (
            <FileRow key={file.fileId} file={file} divided={index > 0} />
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

      <View className="flex-row gap-2">
        <GuideTarget step="express.upload" className="flex-1">
          <AddButton icon={Smartphone} label="This phone" onPress={() => void pickFromPhone()} disabled={full} fill={false} />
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
      ) : (
        <Text className="text-caption text-text-muted">{hint}</Text>
      )}
      {/* A group order prints documents; a plan card's order is the client's own. */}
      {plan ? null : <GroupOrderCard />}
    </View>
  );
}
