import { Check } from "lucide-react-native";
import { useEffect, useRef, useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { Pressable } from "@/components/Pressable";
import { PrimaryButton } from "@/components/PrimaryButton";
import { PrioritySorter } from "@/components/PrioritySorter";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Screen } from "@/components/Screen";

import { useThemeColors } from "@/hooks/useTheme";
import { usePriorityDraft } from "@/hooks/usePriorityDraft";
import { isCompleteRanking, rankingSentence } from "@/lib/priorities";
import { leaveToTab } from "@/lib/tabReturn";
import { usePriorities } from "@/store/priorities";

/** Long enough to read "Saved" before the screen closes, short enough not to wait on. */
const SAVED_BEAT_MS = 600;

/** First-time users choose each factor explicitly. A saved ranking can be
 * reordered in a local draft without clearing any of the other ranks. */
export default function PrioritiesScreen() {
  const router = useRouter();
  const colors = useThemeColors();
  const { returnTo } = useLocalSearchParams<{ returnTo?: string }>();
  const { order, rows, placement, upToDate, ranked: editing, reorder, restore } = usePriorityDraft();
  const saveRanking = usePriorities((state) => state.save);
  const saving = usePriorities((state) => state.saving);
  const saveError = usePriorities((state) => state.saveError);
  const [dragging, setDragging] = useState(false);
  const complete = isCompleteRanking(order);
  const canSave = complete && !saving && !upToDate && !dragging;
  const mounted = useRef(true);
  const leaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Leaving drops a pending close and an old failure, so reopening the screen
  // does not greet the client with last visit's "Not saved".
  useEffect(
    () => {
      mounted.current = true;
      return () => {
        mounted.current = false;
        if (leaveTimer.current) clearTimeout(leaveTimer.current);
        usePriorities.getState().clearSaveError();
      };
    },
    [],
  );

  const save = async () => {
    if (!isCompleteRanking(order) || saving) return;
    const kept = await saveRanking(order);
    if (!kept || !mounted.current) return;
    // Any `returnTo` means the client came here from a screen they were using
    // — Account, or the match they were reading — so saving puts them back on
    // it. Opened with none (a stale link), saving lands Home.
    leaveTimer.current = setTimeout(() => {
      if (returnTo) {
        router.back();
        return;
      }
      leaveToTab(router, "/(tabs)/home");
    }, SAVED_BEAT_MS);
  };

  const buttonLabel = saving
    ? "Saving…"
    : upToDate
      ? "Saved"
      : saveError
        ? "Try again"
        : editing
          ? "Save priorities"
          : "Save and continue";

  return (
    <Screen edges={["bottom"]}>
      <ScrollView scrollEnabled={!dragging} overScrollMode="never" className="gg-screen" contentContainerClassName="gg-page gap-4 pb-6 pt-2">
        <View className="gap-2">
          <Text accessibilityRole="header" className="text-h2 text-text-primary">Your defaults</Text>
          <Text className="text-body text-text-secondary">
            {placement ? "Tap your top choice first, or drag to rank all four." : "Drag or tap to rank future jobs."}
          </Text>
        </View>
        {isCompleteRanking(rows) ? (
          <PrioritySorter
            order={rows}
            placement={placement}
            disabled={saving}
            onDragging={setDragging}
            onChange={(next) => {
              if (leaveTimer.current) clearTimeout(leaveTimer.current);
              reorder(next);
            }}
          />
        ) : null}
        {placement ? <Text className="text-caption text-text-secondary">{rankingSentence(order)}</Text> : null}
      </ScrollView>
      <View className="gg-page gap-2 pb-2 pt-2">
        {saveError && !saving ? (
          <View accessibilityRole="alert">
            <Text className="text-body font-bold text-error">Not saved</Text>
            <Text className="text-caption text-text-secondary">{saveError}</Text>
          </View>
        ) : null}
        <View className="flex-row items-center gap-3">
          {!upToDate && order.length > 0 ? (
            <Pressable
              disabled={saving || dragging}
              accessibilityRole="button"
              accessibilityLabel={editing ? "Restore saved order" : "Start over"}
              onPress={restore}
              className="gg-touch max-w-[35%] items-center justify-center px-1 active:opacity-60"
            >
              <Text className="text-center text-button text-text-secondary">{editing ? "Restore" : "Start over"}</Text>
            </Pressable>
          ) : null}
          <View className="min-w-0 flex-1">
            <PrimaryButton
              label={buttonLabel}
              accessibilityLabel={buttonLabel}
              disabled={!canSave}
              busy={saving}
              icon={upToDate && !saving ? <Check size={18} color={colors.textMuted} aria-hidden /> : undefined}
              onPress={() => void save()}
            />
          </View>
        </View>
      </View>
    </Screen>
  );
}
