import { ChevronRight } from "lucide-react-native";
import { useCallback } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { useFocusEffect, useRouter, type Href } from "expo-router";

import { PrintSticker } from "@/components/PrintSticker";
import { PrimaryButton } from "@/components/PrimaryButton";
import { ErrorState } from "@/components/ErrorState";
import { Screen } from "@/components/Screen";
import { SkeletonBlock } from "@/components/Skeleton";
import { StatusChip } from "@/components/StatusChip";
import { useLiveRefresh } from "@/hooks/useLiveRefresh";
import { useServerDeadlineNow } from "@/hooks/useServerDeadlineNow";
import { useThemeColors } from "@/hooks/useTheme";
import type { SampleBatch } from "@/lib/api";
import { holdLine, sampleBatchHref, sampleBatchSummary, sampleStatusView } from "@/lib/sampleFirst";
import { useSampleBatches } from "@/store/sampleBatches";

/**
 * My samples: every sample a client paid for and the batch it stands for,
 * newest first (gridgo-api#222).
 *
 * Each row says where the sample stands and how long its batch price is
 * held, and opens the sample's own screen to decide or order the batch.
 */
export default function SamplesScreen() {
  const router = useRouter();
  const list = useSampleBatches((state) => state.list);
  const listError = useSampleBatches((state) => state.listError);

  const load = useCallback(() => useSampleBatches.getState().loadList(), []);
  useLiveRefresh(["orders"], load, { refreshOnFocus: false });
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  return (
    <Screen edges={["bottom"]}>
      <ScrollView className="gg-screen" contentContainerClassName="gg-page gap-6 pb-10 pt-2">
        {listError ? <ErrorState label="Samples not loaded" body={listError} onRetry={() => void load()} /> : null}

        {list == null && !listError ? (
          <View className="gap-3" accessibilityLabel="Loading your samples">
            <SkeletonBlock className="h-24 w-full rounded-card" />
            <SkeletonBlock className="h-24 w-full rounded-card" />
          </View>
        ) : null}

        {list && !list.length && !listError ? (
          <View className="gap-5 pt-6">
            <View className="items-center gap-3">
              <PrintSticker name="sample" size={104} />
              <Text className="text-h2 text-text-primary">No samples yet</Text>
              <Text className="px-3 text-center text-body text-text-secondary">
                Choose “Order a sample first” on eligible products to check one piece before ordering a batch.
              </Text>
            </View>
            <View className="gg-card gap-4">
              <Text className="text-body-lg font-bold text-text-primary">Example · 50 shirts</Text>
              <View className="flex-row items-center gap-3">
                <PrintSticker name="bag" size={36} />
                <View className="min-w-0 flex-1 gap-0.5">
                  <Text className="text-body font-bold text-text-primary">Order one sample</Text>
                  <Text className="text-caption text-text-secondary">Pay for one shirt and delivery.</Text>
                </View>
              </View>
              <View className="flex-row items-center gap-3">
                <PrintSticker name="layers" size={36} />
                <View className="min-w-0 flex-1 gap-0.5">
                  <Text className="text-body font-bold text-text-primary">Check the print and fit</Text>
                  <Text className="text-caption text-text-secondary">If you approve, order the 50 shirts separately.</Text>
                </View>
              </View>
            </View>
            <PrimaryButton label="Browse products" onPress={() => router.push("/request/category")} />
          </View>
        ) : null}

        {list?.length ? (
          <View className="gap-3">
            {list.map((batch) => (
              <SampleRow
                key={batch.id}
                batch={batch}
                onPress={() => router.push(sampleBatchHref(batch.id) as Href)}
              />
            ))}
          </View>
        ) : null}
      </ScrollView>
    </Screen>
  );
}

function SampleRow({ batch, onPress }: { batch: SampleBatch; onPress: () => void }) {
  const colors = useThemeColors();
  const view = sampleStatusView(batch);
  const now = useServerDeadlineNow(batch.heldUntil);
  const hold = holdLine(batch, now);
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={[sampleBatchSummary(batch), view.label, hold].filter(Boolean).join(", ")}
      className="gg-card gap-2"
    >
      {({ pressed }) => (
        <>
          <View className="flex-row items-center gap-3">
            <PrintSticker name="sample" size={40} />
            <View className="min-w-0 flex-1">
              <Text className="text-body-lg font-bold text-text-primary">{batch.itemName ?? "Your product"}</Text>
              <Text className="text-caption text-text-secondary">
                Quantity · {batch.batch.quantity.toLocaleString("en-PH")}
              </Text>
            </View>
            <ChevronRight size={18} color={colors.textMuted} strokeWidth={2} aria-hidden />
          </View>
          <View className="items-start">
            <StatusChip tone={view.tone} label={view.label} icon={view.icon} />
          </View>
          {hold ? <Text className="text-caption text-text-secondary">{hold}</Text> : null}
          {pressed ? <View pointerEvents="none" className="gg-pressed absolute inset-0 rounded-card" /> : null}
        </>
      )}
    </Pressable>
  );
}
