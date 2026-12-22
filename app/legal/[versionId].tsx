import { useFocusEffect, useLocalSearchParams } from "expo-router";
import { FileDown } from "lucide-react-native";
import { useCallback, useEffect, useRef, useState } from "react";
import { Linking, ScrollView, Text, View } from "react-native";
import { Pressable } from "@/components/Pressable";

import { ErrorState } from "@/components/ErrorState";
import { Screen } from "@/components/Screen";
import { SkeletonLine } from "@/components/Skeleton";
import { StatusChip } from "@/components/StatusChip";
import { useThemeColors } from "@/hooks/useTheme";
import * as api from "@/lib/api";
import type { LegalVersion } from "@/lib/api";
import { changeNote, legalStatusLook, versionLine } from "@/lib/legal";
import { useLegalConsent } from "@/store/legalConsent";
import { useLegalLibrary } from "@/store/legalLibrary";

/**
 * One legal document, exactly the version that was linked.
 *
 * A version ID is a stable link: the sign-up form, the agreement screen and
 * the library all open the version they showed, so what is read is what is
 * agreed to. It paints at once from whatever list already holds it, then reads
 * the version itself. Text is plain text, set selectable so it can be quoted;
 * a PDF, when GRIDGO published one, opens in the browser from a short-lived
 * link asked for at the tap.
 */
export default function LegalDocumentScreen() {
  const { versionId } = useLocalSearchParams<{ versionId?: string }>();
  // Changing a deep link must retire the previous text, PDF action and scroll position together.
  return <VersionReader key={versionId} versionId={versionId} />;
}

function VersionReader({ versionId }: { versionId?: string }) {
  const colors = useThemeColors();
  const held = useHeldVersion(versionId);
  const [doc, setDoc] = useState<LegalVersion | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [failed, setFailed] = useState(false);
  const [pdfState, setPdfState] = useState<"idle" | "opening" | "failed">("idle");

  const pdfRequest = useRef<symbol | null>(null);

  useFocusEffect(useCallback(() => () => {
    // A signed URL may arrive after the reader has left the screen.
    pdfRequest.current = null;
    setPdfState("idle");
  }, []));

  useEffect(() => {
    if (!versionId) return;
    let live = true;
    api
      .getLegalVersion(versionId)
      .then((read) => {
        if (live) {
          if (read.id !== versionId) {
            setFailed(true);
            return;
          }
          setDoc(read);
          setFailed(false);
        }
      })
      .catch(() => {
        if (live) setFailed(true);
      });
    return () => {
      live = false;
    };
  }, [versionId, attempt]);

  const shown = doc ?? held;

  const openPdf = async () => {
    if (!shown || pdfRequest.current) return;
    const request = Symbol();
    pdfRequest.current = request;
    setPdfState("opening");
    try {
      const { url } = await api.getLegalVersionPdf(shown.id);
      if (pdfRequest.current !== request) return;
      await Linking.openURL(url);
      if (pdfRequest.current === request) setPdfState("idle");
    } catch {
      if (pdfRequest.current === request) setPdfState("failed");
    } finally {
      if (pdfRequest.current === request) pdfRequest.current = null;
    }
  };

  if (!shown) {
    return (
      <Screen edges={["bottom"]}>
        <ScrollView className="gg-screen" contentContainerClassName="gg-page gap-4 pb-8 pt-6">
          {!versionId ? (
            <ErrorState label="Incomplete link" body="Go back and select the document again." />
          ) : failed ? (
            <ErrorState
              label="Could not open this document"
              body="Check your connection or reopen the original link."
              onRetry={() => {
                setFailed(false);
                setAttempt((n) => n + 1);
              }}
            />
          ) : (
            <View className="gap-3" accessibilityLabel="Loading the document">
              <SkeletonLine width="w-3/4" height="h-8" />
              <SkeletonLine width="w-1/2" />
              <SkeletonLine width="w-full" />
              <SkeletonLine width="w-5/6" />
            </View>
          )}
        </ScrollView>
      </Screen>
    );
  }

  const look = legalStatusLook(shown);
  const change = changeNote(shown);

  return (
    <Screen edges={["bottom"]}>
      <ScrollView className="gg-screen">
        <View className="gg-page gap-5 pb-16 pt-4">
          <View className="gap-2">
            <Text className="text-h1 text-text-primary" accessibilityRole="header">
              {shown.title}
            </Text>
            <Text className="text-body text-text-muted">{versionLine(shown)}</Text>
            <View className="flex-row">
              <StatusChip tone={look.tone} label={look.label} icon={look.icon} />
            </View>
          </View>

          {change ? (
            <View className="gap-1">
              <Text className="text-caption text-text-muted">What changed</Text>
              <Text className="text-body text-text-primary">{change}</Text>
            </View>
          ) : null}

          {shown.pdfUrl ? (
            <View className="gap-2">
              <Pressable
                onPress={() => void openPdf()}
                disabled={pdfState === "opening"}
                accessibilityRole="link"
                accessibilityLabel={`Open the ${shown.title} as a PDF`}
                className="gg-btn-secondary self-start"
                style={({ pressed }) => (pressed ? { opacity: 0.7 } : undefined)}
              >
                <FileDown size={18} color={colors.textPrimary} aria-hidden />
                <Text className="text-button text-text-primary">
                  {pdfState === "opening" ? "Opening…" : "Open the PDF"}
                </Text>
              </Pressable>
              {pdfState === "failed" ? (
                <Text className="text-caption text-error" accessibilityRole="alert">
                  The PDF did not open. Check this phone&apos;s connection and try again.
                </Text>
              ) : null}
            </View>
          ) : null}

          {shown.text.trim() ? (
            <Text selectable className="text-body-lg text-text-primary">
              {shown.text}
            </Text>
          ) : null}
        </View>
      </ScrollView>
    </Screen>
  );
}

/** The version as a list on screen already has it, so the reader paints at once. */
function useHeldVersion(versionId: string | undefined): LegalVersion | null {
  const fromLibrary = useLegalLibrary(
    (state) => state.documents.find((doc) => doc.id === versionId) ?? null,
  );
  const fromGate = useLegalConsent(
    (state) =>
      state.pending.find((doc) => doc.id === versionId) ??
      state.notices.find((doc) => doc.id === versionId) ??
      null,
  );
  return fromLibrary ?? fromGate;
}
