import { router, useFocusEffect, type Href } from "expo-router";
import { ChevronRight, Trash2 } from "lucide-react-native";
import { useCallback, useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { Pressable } from "@/components/Pressable";

import { ErrorState } from "@/components/ErrorState";
import { OrderDisclosure } from "@/components/OrderDisclosure";
import { PrintSticker } from "@/components/PrintSticker";
import { Screen } from "@/components/Screen";
import { SkeletonBlock } from "@/components/Skeleton";
import { StatusChip } from "@/components/StatusChip";
import { useThemeColors } from "@/hooks/useTheme";
import { ARTWORK_RETENTION_NOTE } from "@/lib/artworkDeletion";
import {
  DELETION_ROW,
  PRIVACY_KINDS,
  privacyKindTitle,
  privacyRequestLine,
  privacyStatusLook,
  RETENTION_NOTE,
} from "@/lib/legal";
import { usePrivacyRequests } from "@/store/privacyRequests";

const DELETE_ACCOUNT = "/delete-account" as Href;

function requestHref(kind: "access" | "correction"): Href {
  return { pathname: "/privacy/request", params: { kind } } as Href;
}

/**
 * Your data: the three things a client can ask of GRIDGO about their personal
 * data, and what became of each request.
 *
 * Every action sends a request to Operations, who check it is the account
 * holder and answer by hand — nothing here exports, edits or deletes by
 * itself, and the screen says so rather than letting a tap look like it did.
 * The records GRIDGO must keep are said up front, beside the delete.
 */
export default function PrivacyScreen() {
  const requests = usePrivacyRequests((state) => state.requests);
  const status = usePrivacyRequests((state) => state.status);
  const [keepOpen, setKeepOpen] = useState(false);

  useFocusEffect(
    useCallback(() => {
      void usePrivacyRequests.getState().load();
    }, []),
  );

  return (
    <Screen edges={["bottom"]}>
      <ScrollView className="gg-screen">
        <View className="gg-page gap-5 pb-12 pt-4">
          <Text className="text-body text-text-secondary">
            GRIDGO Operations checks your identity and reviews each request.
          </Text>

          <View className="gg-card-flush">
            <ActionRow
              icon="folder"
              title={PRIVACY_KINDS.access.title}
              detail={PRIVACY_KINDS.access.detail}
              onPress={() => router.push(requestHref("access"))}
            />
            <ActionRow
              icon="id"
              title={PRIVACY_KINDS.correction.title}
              detail={PRIVACY_KINDS.correction.detail}
              onPress={() => router.push(requestHref("correction"))}
              divided
            />
            <ActionRow
              icon="delete"
              title={DELETION_ROW.title}
              detail={DELETION_ROW.detail}
              onPress={() => router.push(DELETE_ACCOUNT)}
              divided
            />
          </View>

          <View className="gap-2">
            <Text className="text-h3 text-text-primary" accessibilityRole="header">
              Your requests
            </Text>
            {status === "failed" ? (
              <ErrorState
                label={requests.length ? "Could not refresh" : "Could not load your requests"}
                body={requests.length ? "Your last update is shown below." : "Check your connection and try again."}
                onRetry={() => void usePrivacyRequests.getState().load()}
              />
            ) : null}
            {requests.length ? (
              <View className="gg-card-flush">
                {requests.map((request, index) => {
                  const look = privacyStatusLook(request.status);
                  return (
                    <View
                      key={request.id}
                      accessible
                      accessibilityLabel={`${privacyKindTitle(request.kind)}. ${look.label}. ${privacyRequestLine(request)}${request.resolution?.trim() ? `. ${request.resolution}` : ""}`}
                      className={
                        index > 0
                          ? "gap-2 border-t border-outline-subtle px-4 py-3"
                          : "gap-2 px-4 py-3"
                      }
                    >
                      <View className="flex-row flex-wrap items-center justify-between gap-2">
                        <Text className="shrink text-body-lg font-medium text-text-primary">
                          {privacyKindTitle(request.kind)}
                        </Text>
                        <StatusChip tone={look.tone} label={look.label} icon={look.icon} />
                      </View>
                      <Text className="text-caption text-text-muted">
                        {privacyRequestLine(request)}
                      </Text>
                      {request.resolution?.trim() ? (
                        <Text className="text-body text-text-secondary">{request.resolution}</Text>
                      ) : null}
                    </View>
                  );
                })}
              </View>
            ) : status === "ready" ? (
              <Text className="text-body text-text-secondary">No requests yet.</Text>
            ) : status !== "failed" ? (
              <SkeletonBlock className="h-20 w-full" />
            ) : null}
          </View>

          <View className="gap-3">
            <OrderDisclosure
              title="What GRIDGO keeps"
              summary="Records after deletion and file storage times"
              icon="shield"
              open={keepOpen}
              onToggle={() => setKeepOpen((value) => !value)}
            />
            {keepOpen ? (
              <View className="gap-3 px-1">
                <Text className="text-body text-text-secondary">{RETENTION_NOTE}</Text>
                <Text className="text-body text-text-secondary">{ARTWORK_RETENTION_NOTE}</Text>
              </View>
            ) : null}
          </View>
        </View>
      </ScrollView>
    </Screen>
  );
}

function ActionRow({
  icon,
  title,
  detail,
  onPress,
  divided = false,
}: {
  icon: "folder" | "id" | "delete";
  title: string;
  detail: string;
  onPress: () => void;
  divided?: boolean;
}) {
  const colors = useThemeColors();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityHint={detail}
      className={
        divided
          ? "gg-touch flex-row items-center gap-3 border-t border-outline-subtle px-4 py-3"
          : "gg-touch flex-row items-center gap-3 px-4 py-3"
      }
      style={({ pressed }) => (pressed ? { opacity: 0.7 } : undefined)}
    >
      {icon === "delete" ? (
        <View className="w-8 items-center">
          <Trash2 size={21} color={colors.error} aria-hidden />
        </View>
      ) : <PrintSticker name={icon} size={32} />}
      <View className="min-w-0 flex-1 gap-0.5">
        <Text
          className={
            icon === "delete"
              ? "text-body-lg font-medium text-error"
              : "text-body-lg font-medium text-text-primary"
          }
        >
          {title}
        </Text>
        <Text className="text-caption text-text-muted">{detail}</Text>
      </View>
      <ChevronRight size={20} color={colors.textMuted} aria-hidden />
    </Pressable>
  );
}
