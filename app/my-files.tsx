import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { CircleAlert } from "lucide-react-native";
import { useCallback, useRef, useState } from "react";
import { ScrollView, Text, View } from "react-native";

import { ConfirmDialog } from "@/components/ConfirmDialog";
import { EmptyState } from "@/components/EmptyState";
import { ErrorState } from "@/components/ErrorState";
import { MyFilesUsage } from "@/components/MyFilesUsage";
import { OrderDisclosure } from "@/components/OrderDisclosure";
import { PrintSticker } from "@/components/PrintSticker";
import { SavedFileRow } from "@/components/SavedFileRow";
import { Screen } from "@/components/Screen";
import { SecondaryButton } from "@/components/SecondaryButton";
import { SkeletonBlock, SkeletonLine } from "@/components/Skeleton";
import { useThemeColors } from "@/hooks/useTheme";
import { attachmentFileIds, lineAttachments } from "@/lib/artworkAttachments";
import { ARTWORK_RETENTION_NOTE } from "@/lib/artworkDeletion";
import { DELETE_SAVED_CONFIRM, reuseRefusal } from "@/lib/myFiles";
import { useArtworkAttachments } from "@/store/artworkAttachments";
import { useCart } from "@/store/cart";
import { useExpress } from "@/store/express";
import { useMyFiles } from "@/store/myFiles";

/**
 * Account → My files (gridgo-client#334): the artwork the client chose to keep.
 *
 * Opened from Account it is the library — how full it is, each file with its
 * picture, and three things to do with one: use it on a new order, open it,
 * delete it. Opened from the Artwork step (`lineId`) it is a chooser: the same
 * list, where the one action puts the file on that item without uploading it
 * again, and a file the item cannot take says why instead.
 *
 * Every row's links are signed for five minutes, so the list is read on every
 * visit and again when a picture's link runs out — never kept on the phone.
 */
export default function MyFilesScreen() {
  const router = useRouter();
  const colors = useThemeColors();
  const { lineId, for: target } = useLocalSearchParams<{ lineId?: string; for?: string }>();
  // Opened from Express Files: the chosen file joins that order (gridgo-client#442).
  const forExpress = target === "express";
  const [retentionOpen, setRetentionOpen] = useState(false);
  const [expressError, setExpressError] = useState<string | null>(null);
  const files = useMyFiles((state) => state.files);
  const usage = useMyFiles((state) => state.usage);
  const loadingMore = useMyFiles((state) => state.loadingMore);
  const nextOffset = useMyFiles((state) => state.nextOffset);
  const error = useMyFiles((state) => state.error);
  const confirming = useMyFiles((state) => state.confirming);
  const deleting = useMyFiles((state) => state.deleting);
  const deleteError = useMyFiles((state) => state.deleteError);
  const opening = useMyFiles((state) => state.opening);
  const openError = useMyFiles((state) => state.openError);
  const load = useMyFiles((state) => state.load);

  // Choosing for one basket item: its listing says which files it takes.
  const line = useCart((state) => (lineId ? state.cart?.lines.find((entry) => entry.id === lineId) ?? null : null));
  const choosing = Boolean(lineId) || forExpress;
  const expressFiles = useExpress((state) => forExpress ? state.files : null);
  const attachedIds = new Set(expressFiles?.map((file) => file.fileId) ?? attachmentFileIds(lineAttachments(line)));
  const addLabel = forExpress ? "Add to Express" : choosing ? "Add to this item" : "Use on a new order";
  const selecting = useRef(false);
  const focused = useRef(false);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const savingLine = useArtworkAttachments((state) => (lineId ? state.saving[lineId] === true : false));
  const addError = useArtworkAttachments((state) => (lineId ? state.saveError[lineId] ?? null : null));

  useFocusEffect(
    useCallback(() => {
      focused.current = true;
      void load();
      return () => { focused.current = false; };
    }, [load]),
  );

  const confirmFile = files?.find((file) => file.fileId === confirming) ?? null;
  const problem = forExpress ? expressError : choosing ? addError : deleteError;

  const chooseFile = async (fileId: string, name: string, contentType: string) => {
    if (!forExpress && !lineId) {
      useMyFiles.getState().hold({ fileId, name, contentType });
      router.push("/request/category");
      return;
    }
    // A line can only be changed once at a time. Only the tapped file is busy.
    if (selecting.current || savingLine || attachedIds.has(fileId)) return;
    selecting.current = true;
    setPendingId(fileId);
    try {
      if (forExpress) {
        setExpressError(null);
        const refusal = await useExpress.getState().addSavedFile(fileId);
        setExpressError(refusal);
        if (!refusal && focused.current) router.back();
      } else if (lineId) {
        const result = await useArtworkAttachments.getState().attachSaved(lineId, fileId);
        if (result.ok && focused.current) router.back();
      }
    } finally {
      selecting.current = false;
      setPendingId(null);
    }
  };

  return (
    <Screen edges={["bottom"]}>
      <ScrollView overScrollMode="never" className="gg-screen">
        <View className="gg-page gap-4 pb-10 pt-3">
          {choosing && files?.length ? (
            <Text className="text-body text-text-secondary">
              {forExpress
                ? "Choose a saved file for Express."
                : `Choose a saved file for ${line?.listing?.name ?? "this item"}.`}
            </Text>
          ) : null}

          {usage && !choosing ? <MyFilesUsage usage={usage} /> : null}

          {problem ? (
            <View className="flex-row items-start gap-2" accessibilityRole="alert">
              <View className="pt-0.5">
                <CircleAlert size={16} color={colors.error} strokeWidth={2} aria-hidden />
              </View>
              <Text className="min-w-0 flex-1 text-body text-error">{problem}</Text>
            </View>
          ) : null}

          {error && !files ? (
            <ErrorState label="My files not loaded" body={error} onRetry={() => void load()} />
          ) : !files ? (
            <View className="gg-card-flush" accessibilityRole="progressbar" accessibilityLabel="Loading My files">
              {[0, 1, 2].map((index) => (
                <View
                  key={index}
                  className={index ? "flex-row gap-3 border-t border-outline-subtle px-4 py-4" : "flex-row gap-3 px-4 py-4"}
                >
                  <SkeletonBlock className="h-20 w-20 rounded-sm" />
                  <View className="flex-1 gap-2 pt-1">
                    <SkeletonLine width="w-2/3" />
                    <SkeletonLine width="w-1/3" />
                  </View>
                </View>
              ))}
            </View>
          ) : files.length ? (
            <View className="gap-3">
              <View className="gg-card-flush">
                {files.map((file, index) => (
                  <SavedFileRow
                    key={file.fileId}
                    file={file}
                    divided={index > 0}
                    deletable={!choosing}
                    onStale={() => load()}
                    onDelete={() => useMyFiles.getState().askDelete(file.fileId)}
                    onOpen={() => void useMyFiles.getState().open(file.fileId)}
                    opening={opening[file.fileId] === true}
                    openError={openError[file.fileId] ?? null}
                    use={{
                      label: addLabel,
                      attached: attachedIds.has(file.fileId),
                      busy: pendingId === file.fileId,
                      disabled: pendingId !== null || savingLine,
                      onPress: () => void chooseFile(file.fileId, file.originalFilename, file.detectedContentType),
                      refusal: reuseRefusal(file, forExpress ? null : line?.listing ?? null),
                    }}
                  />
                ))}
              </View>
              {error ? <Text className="text-caption text-error">{error}</Text> : null}
              {nextOffset != null ? (
                <SecondaryButton
                  label={loadingMore ? "Loading…" : "Show more files"}
                  disabled={loadingMore}
                  onPress={() => void useMyFiles.getState().loadMore()}
                />
              ) : null}
            </View>
          ) : (
            <EmptyState
              title="Nothing saved yet"
              illustration={<PrintSticker name="folder" size={60} />}
              body={forExpress
                ? "Upload a file from your phone to continue with Express."
                : "On the Artwork step, choose “Save to My files” to reuse a file here."}
              {...(choosing
                ? { actionLabel: forExpress ? "Back to Express" : "Back to your artwork", onAction: () => router.back() }
                : { actionLabel: "Start a print job", onAction: () => router.push("/request/category") })}
            />
          )}

          <View className="gap-2">
            {choosing ? (
              <OrderDisclosure
                icon="shield"
                title="How long GRIDGO keeps files"
                summary="Saved files stay until you delete them or close your account."
                open={retentionOpen}
                onToggle={() => setRetentionOpen((open) => !open)}
              />
            ) : (
              <Text className="text-body font-medium text-text-primary">How long GRIDGO keeps files</Text>
            )}
            {!choosing || retentionOpen ? (
              <Text className="text-caption text-text-secondary">{ARTWORK_RETENTION_NOTE}</Text>
            ) : null}
          </View>
        </View>
      </ScrollView>

      <ConfirmDialog
        visible={confirmFile != null}
        question={DELETE_SAVED_CONFIRM.question(confirmFile?.originalFilename ?? "this file")}
        body={DELETE_SAVED_CONFIRM.body}
        confirmLabel={deleting ? "Deleting…" : "Delete file"}
        cancelLabel="Keep it"
        tone="destructive"
        busy={deleting}
        onConfirm={() => void useMyFiles.getState().confirmDelete()}
        onCancel={() => useMyFiles.getState().cancelDelete()}
      />
    </Screen>
  );
}
