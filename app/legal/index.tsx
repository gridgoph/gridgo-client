import { router, useFocusEffect, useLocalSearchParams, type Href } from "expo-router";
import { ChevronRight } from "lucide-react-native";
import { useCallback } from "react";
import { ScrollView, Text, View } from "react-native";
import { Pressable } from "@/components/Pressable";

import { ErrorState } from "@/components/ErrorState";
import { LegalDocumentRow } from "@/components/legal/LegalDocumentRow";
import { PrintSticker } from "@/components/PrintSticker";
import { Screen } from "@/components/Screen";
import { SkeletonBlock } from "@/components/Skeleton";
import { useThemeColors } from "@/hooks/useTheme";
import { libraryOrder } from "@/lib/legal";
import { legalGateFor, useLegalConsent } from "@/store/legalConsent";
import { useSession } from "@/store/session";
import { useLegalLibrary } from "@/store/legalLibrary";

const PRIVACY = "/privacy" as Href;

/**
 * Account > Legal & Privacy: every document GRIDGO has in effect for clients,
 * read from the API so a newly published version is here without an update.
 *
 * Each row says its version and whether it is still placeholder text. Below
 * the documents is the way to the client's own data — the half of privacy that
 * is something they can do rather than something they can read.
 */
export default function LegalLibraryScreen() {
  const colors = useThemeColors();
  const documents = useLegalLibrary((state) => state.documents);
  const status = useLegalLibrary((state) => state.status);

  useFocusEffect(
    useCallback(() => {
      void useLegalLibrary.getState().load({ force: true });
    }, []),
  );

  const { from } = useLocalSearchParams<{ from?: string }>();
  const userId = useSession((s) => s.user?.id ?? null);
  const notices = useLegalConsent((s) => from === "notices" && userId && legalGateFor(s, userId) === "clear" ? s.notices : null);
  // Only highlight versions still present in the current client library.
  const ids = new Set(notices?.map((doc) => doc.id));
  const ordered = libraryOrder(documents);
  const updates = ordered.filter((doc) => ids.has(doc.id));
  const other = ordered.filter((doc) => !ids.has(doc.id));

  return (
    <Screen edges={["bottom"]}>
      <ScrollView className="gg-screen">
        <View className="gg-page gap-6 pb-16 pt-4">
          {updates.length > 0 ? (
            <View className="gap-2">
              <Text className="text-h3 text-text-primary" accessibilityRole="header">Policy notices</Text>
              <View className="gg-card-flush">
                {updates.map((doc, index) => (
                  <LegalDocumentRow key={doc.id} doc={doc} divided={index > 0} showChange />
                ))}
              </View>
            </View>
          ) : null}

          {other.length > 0 || !ordered.length ? (
            <View className="gap-2">
              <Text className="text-h3 text-text-primary" accessibilityRole="header">
                {updates.length ? "Other documents" : "Documents"}
              </Text>
              {other.length ? (
                <View className="gg-card-flush">
                  {other.map((doc, index) => (
                    <LegalDocumentRow key={doc.id} doc={doc} divided={index > 0} />
                  ))}
                </View>
              ) : status === "failed" ? (
                <ErrorState
                  label="Could not load the documents"
                  body="Check this phone's connection and try again."
                  onRetry={() => void useLegalLibrary.getState().load({ force: true })}
                />
              ) : status === "unsupported" || status === "ready" ? (
                <View className="gg-card">
                  <Text className="text-body text-text-secondary">
                    No documents published yet.
                  </Text>
                </View>
              ) : (
                <View accessibilityLabel="Loading the documents">
                  <SkeletonBlock className="h-64 w-full" />
                </View>
              )}
            </View>
          ) : null}

          <View className="gap-2">
            <Text className="text-h3 text-text-primary" accessibilityRole="header">
              Your privacy
            </Text>
            <Pressable
              onPress={() => router.push(PRIVACY)}
              accessibilityRole="button"
              accessibilityLabel="Your data"
              accessibilityHint="View, correct or delete your personal data"
              className="gg-touch flex-row items-center gap-3 rounded-card border border-outline bg-surface px-4 py-3"
              style={({ pressed }) => (pressed ? { opacity: 0.7 } : undefined)}
            >
              <PrintSticker name="key" size={36} />
              <View className="min-w-0 flex-1 gap-0.5">
                <Text className="text-body-lg font-medium text-text-primary">Your data</Text>
                <Text className="text-caption text-text-muted">
                  View, correct or delete your personal data
                </Text>
              </View>
              <ChevronRight size={20} color={colors.textMuted} aria-hidden />
            </Pressable>
          </View>
        </View>
      </ScrollView>
    </Screen>
  );
}
