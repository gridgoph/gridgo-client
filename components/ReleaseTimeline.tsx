import { ChevronDown, ChevronUp } from "lucide-react-native";
import { useState, type ReactElement } from "react";
import { FlatList, Text, View } from "react-native";

import { Pressable } from "@/components/Pressable";
import { StatusChip } from "@/components/StatusChip";
import { useThemeColors } from "@/hooks/useTheme";
import {
  RELEASE_LABEL_LOOK,
  RELEASE_LABELS,
  WHATS_NEW_HISTORY_COPY,
  releaseAccessibilityLabel,
  releasePlace,
  type ReleaseNotes,
} from "@/lib/whatsNewHistory";

type Props = {
  releases: ReleaseNotes[];
  /** Only a native GRIDGO build can report which release is installed. */
  installedVersion: string | null;
  header: ReactElement | null;
  empty: ReactElement;
};

const PREVIEW_SIZE = 3;
type Display = "closed" | "preview" | "all";

/** Keep choices by version across a refresh and while rows scroll out of view. */
export function ReleaseTimeline({ releases, installedVersion, header, empty }: Props) {
  const colors = useThemeColors();
  const [choices, setChoices] = useState<Partial<Record<string, Display>>>({});

  return (
    <FlatList
      className="gg-screen"
      contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 24 }}
      data={releases}
      extraData={choices}
      keyExtractor={(release) => release.version}
      ListHeaderComponent={header}
      ListEmptyComponent={empty}
      ItemSeparatorComponent={Divider}
      renderItem={({ item, index }) => {
        const { version, kind, notes } = item;
        const place = releasePlace(version, installedVersion);
        const display = choices[version] ?? (index === 0 || place === "installed" ? "preview" : "closed");
        const expanded = display !== "closed";
        const visible = display === "all" ? notes : notes.slice(0, PREVIEW_SIZE);
        const show = (next: Display) => setChoices((old) => ({ ...old, [version]: next }));
        const Chevron = expanded ? ChevronUp : ChevronDown;
        const look = kind ? RELEASE_LABEL_LOOK[kind] : null;
        return (
          <View>
            <Pressable
              testID={`release:${version}`}
              accessibilityRole="button"
              accessibilityState={{ expanded }}
              accessibilityLabel={releaseAccessibilityLabel(item, place)}
              onPress={() => show(expanded ? "closed" : "preview")}
              className="gg-touch flex-row items-center gap-3 py-3"
              style={({ pressed }) => pressed ? { opacity: 0.7 } : undefined}
            >
              <View className="min-w-0 flex-1 gap-1">
                <View className="flex-row flex-wrap items-center gap-2">
                  <Text className="shrink text-h3 text-text-primary" style={{ fontVariant: ["tabular-nums"] }}>
                    {version}
                  </Text>
                  {look && kind ? (
                    <StatusChip tone={look.tone} icon={look.icon} label={RELEASE_LABELS[kind]} />
                  ) : null}
                </View>
                {place === "installed" || place === "newer" ? (
                  <Text className="text-caption font-medium text-text-secondary">
                    {WHATS_NEW_HISTORY_COPY[place]}
                  </Text>
                ) : null}
              </View>
              <Chevron size={20} color={colors.textSecondary} aria-hidden />
            </Pressable>
            {expanded ? (
              <View className="gap-2 pb-4">
                {visible.map((note, i) => (
                  <View key={i} className="flex-row gap-2">
                    <Text aria-hidden className="text-body text-text-secondary">•</Text>
                    <Text className="flex-1 text-body text-text-secondary">{note}</Text>
                  </View>
                ))}
                {notes.length > visible.length ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Show all ${notes.length} changes in version ${version}`}
                    onPress={() => show("all")}
                    className="gg-touch justify-center self-start py-2"
                    style={({ pressed }) => pressed ? { opacity: 0.7 } : undefined}
                  >
                    <Text className="text-body font-bold text-text-primary">Show all {notes.length} changes</Text>
                  </Pressable>
                ) : null}
              </View>
            ) : null}
          </View>
        );
      }}
    />
  );
}

function Divider() {
  return <View className="gg-divider" />;
}
