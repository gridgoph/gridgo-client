import { CircleCheck, FileText, Folder, Link2, Smartphone, X } from "lucide-react-native";
import { useEffect, useRef, useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import { FormScreen } from "@/components/FormScreen";
import { GroupOrderCard } from "@/components/express/GroupOrderCard";
import { useThemeColors } from "@/hooks/useTheme";
import type { Flow } from "@/hooks/useServiceOrder";
import * as api from "@/lib/api";
import { artworkErrorMessage } from "@/lib/artworkUpload";
import { checkedLink, designLinkFormats, linkLabel, linkVerdict, parseDesignLink } from "@/lib/designLink";
import { expressFileProblem } from "@/lib/express";
import { EXPRESS_MAX_LINKS, expressLinksOffered } from "@/lib/expressDesignLinks";
import { liveGeneration } from "@/lib/live";
import { FILE_PICKER_NEEDS_REBUILD, getDocumentPickerNative } from "@/lib/nativeModules";
import { type Job, orderedQuantity } from "@/lib/serviceOrder";
import { measureFileSize } from "@/lib/upload/fileSize";
import { EXPRESS_LIMIT_BYTES, isOverLimit, tooLargeLine, uploadLimitBytes } from "@/lib/upload/limits";
import { useExpressGroup } from "@/store/expressGroup";
import { Action, Bar, ErrorLine, fileDetails, Mark, Steps } from "./Common";

export function Files({ flow, job, missingLink = false, done }: {
  flow: Flow; job: Job;
  /** A link pasted before the app closed, which is never kept. */
  missingLink?: boolean;
  done?: () => void;
}) {
  const colors = useThemeColors();
  const [saved, setSaved] = useState<api.SavedFilesPage | null>(null);
  const [link, setLink] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const upload = useRef<api.UploadHandle | null>(null);
  const active = useRef(true);
  const { files, links, service } = job;
  const formats = service.formats.filter((f) => f.active && f.inputKind === "file");
  const allowLinks = !service.express || (expressLinksOffered(flow.settings) && links.length < EXPRESS_MAX_LINKS);
  const urls = allowLinks ? designLinkFormats(service.formats) : [];
  useEffect(() => {
    active.current = true;
    void useExpressGroup.getState().loadMine();
    return () => {
      active.current = false;
      upload.current?.cancel();
    };
  }, []);

  async function run(task: (live: () => boolean) => Promise<void>) {
    if (busy) return;
    const owner = liveGeneration();
    const live = () => active.current && liveGeneration() === owner;
    setBusy(true);
    flow.setError("");
    try {
      await task(live);
    } catch {
      if (live()) flow.setError("Couldn’t add the artwork. Check your connection and try again.");
    } finally {
      if (live()) setBusy(false);
    }
  }

  function keep(file: api.StoredFile) {
    const format = formats.find((f) => f.mimeTypes.includes(file.detectedContentType));
    if (!format) return flow.setError("This service doesn’t accept that file type.");
    const problem = service.express ? expressFileProblem(file) : null;
    if (problem || file.state !== "ready" || file.artworkCheck?.status === "failed") {
      return flow.setError(problem ?? "Choose a file that’s ready to print.");
    }
    if (files.some((f) => f.file.fileId === file.fileId)) return flow.setError("That file is already here.");
    flow.change({ ...job, files: [...files, { file, formatCode: format.code }] });
    setSaved(null);
  }

  function pick() {
    void run(async (live) => {
      const picker = getDocumentPickerNative();
      if (!picker) return flow.setError(FILE_PICKER_NEEDS_REBUILD);
      const result = await picker.getDocumentAsync({
        type: formats.flatMap((f) => f.mimeTypes),
        copyToCacheDirectory: true,
      });
      if (result.canceled || !live()) return;
      const asset = result.assets[0];
      const size = await measureFileSize(asset);
      if (!live()) return;
      const limit = uploadLimitBytes("artwork", asset, service.express ? EXPRESS_LIMIT_BYTES : null);
      if (limit && isOverLimit(size, limit)) return flow.setError(tooLargeLine(size, limit));
      upload.current = api.uploadFile(asset, "artwork");
      flow.setUploading(true);
      let file: api.StoredFile;
      try {
        file = await upload.current.done.finally(() => flow.setUploading(false));
      } catch (error) {
        // The reason and what to do about it. "Check your connection" for a
        // wrong kind of file or one too big sent people round the same refusal.
        if (live()) flow.setError(artworkErrorMessage(error));
        return;
      }
      if (live()) keep(file);
    });
  }

  function paste() {
    void run(async (live) => {
      const parsed = parseDesignLink(link ?? "", urls);
      if (!parsed.ok) return flow.setError(parsed.message);
      const check = await api.checkArtworkLink(parsed.link);
      if (!live()) return;
      if (!check) return flow.setError("Can’t check this link. Upload the file instead.");
      const verdict = linkVerdict({ phase: "checked", check });
      if (verdict?.blocks) return flow.setError([verdict.title, verdict.body].join(" "));
      const item = checkedLink(parsed.link, check, urls);
      if (links.some((l) => l.url === item.url)) return flow.setError("That link is already here.");
      flow.change({ ...job, links: [...links, item] });
      setLink(null);
    });
  }

  function list(offset = 0) {
    void run(async (live) => {
      const page = await api.listSavedFiles(offset);
      if (live()) setSaved((prior) => (offset && prior ? { ...page, files: [...prior.files, ...page.files] } : page));
    });
  }

  const reason = busy ? "Checking…" : allowLinks && link?.trim() ? "Add or clear the link." :
    !files.length ? "Add a file to continue." : !orderedQuantity(job) ? "Check your file and quantity." : "";
  return (
    <FormScreen
      contentContainerStyle={{ padding: 16, gap: 12 }}
      footer={
        <Bar>
          {flow.unified && !busy && !!reason && <Text accessibilityLiveRegion="polite" className="text-caption text-text-secondary">{reason}</Text>}
          <Action
            title={busy ? "Checking…" : "Continue"}
            disabled={!!reason}
            onPress={() => { done?.(); flow.go(flow.bigForm ? "big" : "preview"); }}
          />
        </Bar>
      }
    >
      <Steps index={0} unified={flow.unified} />
      {[
        ...files.map(({ file }) => ({
          name: file.originalFilename,
          details: fileDetails(file),
          remove: () => flow.change({ ...job, files: files.filter((f) => f.file !== file) }),
        })),
        ...links.map((l) => ({
          name: linkLabel(l),
          details: l.url,
          remove: () => flow.change({ ...job, links: links.filter((other) => other !== l) }),
        })),
      ].map((row, index) => (
        <View key={index} className="flex-row items-center gap-3 rounded-card border border-outline bg-surface py-3 pl-3">
          <Mark icon={index < files.length ? FileText : Link2} />
          <View className="min-w-0 flex-1">
            <Text numberOfLines={1} className="text-body-lg font-bold text-text-primary">
              {row.name}
            </Text>
            <Text numberOfLines={1} className="text-caption text-text-muted">
              {row.details}
            </Text>
          </View>
          <CircleCheck color={colors.success} size={22} />
          <Pressable
            disabled={busy}
            accessibilityRole="button"
            accessibilityLabel={"Remove " + row.name}
            onPress={row.remove}
            className="gg-touch items-center justify-center"
          >
            <X size={18} color={colors.textMuted} />
          </Pressable>
        </View>
      ))}
      <View className="flex-row gap-2">
        <Pressable accessibilityRole="button" disabled={busy} className="gg-btn-secondary flex-1" onPress={pick}>
          <Smartphone size={18} color={colors.textPrimary} />
          <Text className="text-button text-text-primary">This phone</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          disabled={busy}
          className="gg-btn-secondary flex-1"
          onPress={() => (saved ? setSaved(null) : list())}
        >
          <Folder size={18} color={colors.textPrimary} />
          <Text className="text-button text-text-primary">My files</Text>
        </Pressable>
      </View>
      {saved && (
        <View className="gg-card gap-2">
          {!saved.files.length && <Text className="text-body text-text-secondary">No saved files yet.</Text>}
          {saved.files.map((f) => (
            <Pressable
              key={f.fileId}
              accessibilityRole="button"
              className="min-h-11 justify-center"
              disabled={busy || f.unavailable}
              onPress={() =>
                run(async (live) => {
                  const full = await api.getFile(f.fileId);
                  if (live()) keep(full);
                })
              }
            >
              <Text className="text-body text-text-primary">
                {f.originalFilename}
                {f.unavailable && " · Unavailable"}
              </Text>
            </Pressable>
          ))}
          {saved.nextOffset != null && (
            <Pressable
              accessibilityRole="button"
              className="min-h-11 justify-center"
              disabled={busy}
              onPress={() => list(saved.nextOffset!)}
            >
              <Text className="text-button text-text-primary">More files</Text>
            </Pressable>
          )}
        </View>
      )}
      {!!urls.length && (
        <Pressable
          accessibilityRole="button"
          disabled={busy}
          className="gg-btn-secondary"
          onPress={() => setLink(link == null ? "" : null)}
        >
          <Link2 size={20} color={colors.textPrimary} />
          <Text className="text-button text-text-primary">Paste a link</Text>
          <Text numberOfLines={1} className="shrink text-caption text-text-secondary">
            {urls.map((f) => f.displayName).join(", ")}
          </Text>
        </Pressable>
      )}
      {allowLinks && link != null && (
        <>
          <TextInput
            accessibilityLabel="Design link"
            className="gg-field px-3"
            value={link}
            onChangeText={setLink}
            editable={!busy}
            autoCapitalize="none"
            keyboardType="url"
            autoCorrect={false}
            placeholder="https://"
            placeholderTextColor={colors.textMuted}
          />
          <Pressable accessibilityRole="button" disabled={busy} className="gg-btn-secondary" onPress={paste}>
            <Text className="text-button text-text-primary">Check and add link</Text>
          </Pressable>
        </>
      )}
      <ErrorLine text={flow.error} />
      {missingLink && <ErrorLine text="Paste your design link again, or continue without it." />}
      <Text className="text-body text-text-muted">
        {formats.map((f) => f.displayName).join(", ")}. The map only shows shops that accept your file or link.
      </Text>
      {!!links.length && !files.length && (
        <Text className="text-body text-text-secondary">Add the file too. The link goes with it.</Text>
      )}
      <GroupOrderCard />
    </FormScreen>
  );
}
