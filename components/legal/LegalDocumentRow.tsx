import { router } from "expo-router";
import { ChevronRight } from "lucide-react-native";
import { Text, View } from "react-native";
import { Pressable } from "@/components/Pressable";

import { PrintSticker } from "@/components/PrintSticker";
import { StatusChip } from "@/components/StatusChip";
import { useThemeColors } from "@/hooks/useTheme";
import type { LegalVersion } from "@/lib/api";
import { ARTWORK_RIGHTS_ID, PRIVACY_ID, changeNote, legalDocumentHref, legalStatusLook, versionLine } from "@/lib/legal";

/**
 * One document as a way in: its title, which version this is, and whether it
 * is still placeholder text. Sits in a `gg-card-flush` list; `divided` draws
 * the hairline above every row but the first.
 */
export function LegalDocumentRow({
  doc,
  divided = false,
  showChange = false,
}: {
  doc: LegalVersion;
  divided?: boolean;
  /** Under the version, what changed — on the agreement screen. */
  showChange?: boolean;
}) {
  const colors = useThemeColors();
  const look = legalStatusLook(doc);
  const change = showChange ? changeNote(doc) : null;
  return (
    <Pressable
      onPress={() => router.push(legalDocumentHref(doc))}
      accessibilityRole="button"
      accessibilityLabel={`Read the ${doc.title}`}
      accessibilityHint={`${versionLine(doc)}. ${look.label}.`}
      className={
        divided
          ? "gg-touch flex-row items-center gap-3 border-t border-outline-subtle px-4 py-3"
          : "gg-touch flex-row items-center gap-3 px-4 py-3"
      }
      style={({ pressed }) => (pressed ? { opacity: 0.7 } : undefined)}
    >
      <PrintSticker
        name={doc.documentId === PRIVACY_ID ? "shield" : doc.documentId === ARTWORK_RIGHTS_ID ? "sample"
          : doc.documentId === "age-policy" ? "id" : doc.documentId === "cookie-notice" ? "settings" : "document"}
        size={34}
      />
      <View className="min-w-0 flex-1 gap-1">
        <Text className="text-button text-text-primary">{doc.title}</Text>
        <Text className="text-caption text-text-secondary">{versionLine(doc)}</Text>
        {change ? <Text className="text-caption text-text-secondary">{change}</Text> : null}
        <View className="flex-row">
          <StatusChip tone={look.tone} label={look.label} icon={look.icon} />
        </View>
      </View>
      <ChevronRight size={20} color={colors.textMuted} aria-hidden />
    </Pressable>
  );
}
