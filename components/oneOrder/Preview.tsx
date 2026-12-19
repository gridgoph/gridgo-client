import { Image } from "expo-image";
import { Check, FileText } from "lucide-react-native";
import { useEffect, useRef } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import { FormScreen } from "@/components/FormScreen";
import { Action, Bar, ErrorLine, Steps } from "@/components/orderFlow/Common";
import { ArtworkPreview } from "@/components/orderFlow/Preview";
import { useArtworkImage } from "@/hooks/useArtworkImage";
import { useOneQuote } from "@/hooks/useOneQuote";
import { useThemeColors } from "@/hooks/useTheme";
import type { BigOrderTrigger, StoredFile } from "@/lib/api";
import { filePageCount } from "@/lib/express";
import { adminTrigger, calendarProblem, fileSize, oneBody, previewTiming, selectable, sizeChanges, sizeLabel, type Calendar, type Timing, type Unit } from "@/lib/oneOrder";
import { pinPesos } from "@/lib/printerMap";
import { dateWords, jobSummary } from "@/lib/serviceOrder";
import { Controls, Label, type Editor } from "./Controls";
import { When } from "./When";

export function ServicePill({ title }: { title: string }) {
  return <Text numberOfLines={1} className="max-w-40 rounded-pill bg-surface-variant px-3 py-1 text-caption font-bold uppercase tracking-widest text-text-primary">{title}</Text>;
}

function FileCard({ file, unit }: { file: StoredFile; unit: Unit }) {
  const art = useArtworkImage(file.fileId, file);
  const c = useThemeColors();
  const size = fileSize(file, unit);
  const pages = filePageCount(file);
  return (
    <Pressable className="flex-row items-center gap-3 rounded-card bg-surface-variant p-3" accessibilityRole="button" onPress={art.openFile}>
      <View className="h-14 w-16 items-center justify-center overflow-hidden rounded-field bg-slip-paper">
        {art.uri ? <Image source={{ uri: art.uri }} contentFit="contain" style={{ width: 64, height: 56 }} onError={art.markUnrenderable} /> :
          <FileText color={c.actionYellowOn} />}
      </View>
      <View className="flex-1">
        <Text className="text-body-lg font-bold text-text-primary">{file.originalFilename}</Text>
        <Text className="text-caption text-text-secondary">
          {[pages && (pages === 1 ? "1 page" : pages + " pages"), size ? "detected " + sizeLabel(size, unit) : file.detected?.pageSize].filter(Boolean).join(" · ")}
        </Text>
        <ErrorLine text={art.openError ?? ""} />
      </View>
    </Pressable>
  );
}

export function Preview({ job, change, timing: choice, choose, proceed, error, focusWhen = false, missingNotes = false }: Editor & {
  /** Notes typed before the app closed, which are never kept. */
  missingNotes?: boolean;
  error?: string; timing?: Timing; choose: (choice: Timing) => void; proceed: (trigger: BigOrderTrigger | undefined, selected?: Timing) => void; focusWhen?: boolean;
}) {
  const c = useThemeColors();
  const scroll = useRef<{ scrollTo?: (opts: { y: number; animated?: boolean }) => void }>(null);
  const waiting = useRef(focusWhen);
  const problem = calendarProblem(job);
  const quote = useOneQuote<Calendar>("calendar", problem ? null : {
    ...oneBody(job), ...(choice?.mode === "dated" && choice.date ? { date: choice.date } : {}),
  });
  const timing = previewTiming(choice, quote.data);
  // Only the calendar knows whether a shop can print this product now.
  const undecided = !choice && !quote.data && !job.service.express;
  const notesAt = useRef(0);
  const asking = useRef(missingNotes);
  const settled = !!problem || !!quote.data || !!quote.error;
  useEffect(() => {
    if (!asking.current || !settled) return;
    asking.current = false;
    scroll.current?.scrollTo?.({ y: notesAt.current, animated: false });
  }, [settled]);
  const selected = timing.mode === "dated" && quote.data?.days.find(d => d.day === timing.date);
  const valid = selected && selectable(selected) && selected.day >= quote.data!.today;
  const hit = adminTrigger(job, quote.admin);
  const mismatch = sizeChanges(job).some(d => !d.kept);
  const enabled = !!hit || (quote.fresh && (timing.mode === "now" || valid));
  const reason = problem || (quote.loading ? "Checking availability…" :
    quote.fresh && timing.mode === "dated" && !valid ?
      !timing.date ? "Choose a date." : "Choose another date." : "");
  const summary = [
    job.measurement && job.service.measureUnit && sizeLabel(job.measurement, job.service.measureUnit),
    jobSummary(job), undecided ? "" : timing.mode === "now" ? "Print now" : timing.date && dateWords(timing.date),
  ].filter(Boolean).join(" · ");
  return (
    <FormScreen scrollRef={scroll} contentContainerStyle={{ paddingHorizontal: 18, paddingVertical: 12, gap: 16 }}
      footer={<Bar>
        <ErrorLine text={error || quote.error} retry={error ? undefined : quote.retry} />
        {missingNotes && <ErrorLine text="Type your notes for the shop again, or continue without them." />}
        <View className="flex-row flex-wrap items-center gap-3">
          <View className="h-10 w-10 items-center justify-center rounded-pill bg-action-yellow"><Check size={20} color={c.actionYellowOn} /></View>
          <View className="min-w-28 flex-1">
            <Text className="text-body-lg font-bold text-text-primary">Looks right</Text>
            <Text className="text-caption text-text-secondary">{summary}</Text>
          </View>
          <Text accessibilityLiveRegion="polite" className="text-body font-bold text-text-primary">
            {quote.loading ? "Checking…" : quote.fresh && valid ? pinPesos(selected.priceMinor) : "Priced next"}
          </Text>
        </View>
        {!enabled && !!reason && <Text accessibilityLiveRegion="polite" className="text-caption text-text-secondary">{reason}</Text>}
        <Action title={mismatch ? "Confirm the size first" : "Choose who prints it"} disabled={!enabled} onPress={() => enabled && proceed(hit, undecided ? undefined : timing)} />
      </Bar>}>
      <Steps index={1} unified />
      {job.files.map(({ file }) => job.service.express ? <ArtworkPreview key={file.fileId} file={file} /> :
        <FileCard key={file.fileId} file={file} unit={job.service.measureUnit ?? "in"} />)}
      <Controls job={job} change={change} prices={quote.fresh ? quote.data?.finishingPrices : null} />
      <View className="gap-2" onLayout={event => { notesAt.current = event.nativeEvent.layout.y; }}>
        <Label>Notes for the shop</Label>
        <TextInput accessibilityLabel="Notes for the shop" multiline maxLength={300} textAlignVertical="top"
          className="min-h-20 rounded-card border border-outline bg-surface p-3 text-body text-text-primary"
          placeholder="Add instructions for the shop" placeholderTextColor={c.textMuted}
          value={job.specialInstructions ?? ""} onChangeText={specialInstructions => change({ ...job, specialInstructions })} />
        <Text className="text-caption text-text-muted">Optional. The shop reads this before accepting your order.</Text>
      </View>
      <View onLayout={event => {
        if (waiting.current && quote.data) {
          waiting.current = false;
          scroll.current?.scrollTo?.({ y: event.nativeEvent.layout.y, animated: false });
        }
      }}>
        <When calendar={quote.data} fresh={quote.fresh} timing={undecided ? undefined : timing} choose={choose} />
      </View>
    </FormScreen>
  );
}
