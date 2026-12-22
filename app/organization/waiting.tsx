import { router, useFocusEffect } from "expo-router";
import { X } from "lucide-react-native";
import { useCallback, useState } from "react";
import { ScrollView, Text, View } from "react-native";

import { ConfirmDialog } from "@/components/ConfirmDialog";
import { EmptyState } from "@/components/EmptyState";
import { ErrorState } from "@/components/ErrorState";
import { NotFresh, PartnerGate, ProblemLine } from "@/components/organization/MemberParts";
import { Pressable } from "@/components/Pressable";
import { PrintSticker } from "@/components/PrintSticker";
import { Screen } from "@/components/Screen";
import { SecondaryButton } from "@/components/SecondaryButton";
import { SkeletonList } from "@/components/Skeleton";
import { useLiveRefresh } from "@/hooks/useLiveRefresh";
import { useThemeColors } from "@/hooks/useTheme";
import { lastDay, memberSinceLabel } from "@/lib/memberships";
import { countOf, MEMBER_LIST_ROUTE } from "@/lib/organizationMembers";
import type { MemberListEntry } from "@/lib/organizationMembersApi";
import { useMemberInvite } from "@/store/memberInvite";

/** Invite → Waiting to confirm: the listed people who have not answered yet. */
export default function WaitingScreen() {
  const entries = useMemberInvite((s) => s.entries);
  const counts = useMemberInvite((s) => s.entryCounts);
  const next = useMemberInvite((s) => s.entriesNext);
  const status = useMemberInvite((s) => s.entriesStatus);
  const error = useMemberInvite((s) => s.entriesError);
  const loadingMore = useMemberInvite((s) => s.loadingMore);
  const removing = useMemberInvite((s) => s.removing);
  const removeError = useMemberInvite((s) => s.removeError);
  const [selected, setSelected] = useState<string | null>(null);
  const asking = entries.find((entry) => entry.id === selected);

  const load = useCallback(() => useMemberInvite.getState().loadEntries(), []);
  useLiveRefresh(["identity"], load, { refreshOnFocus: false });
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  return (
    <Screen edges={["bottom"]}>
      <ScrollView className="gg-screen">
        <PartnerGate>
          <View className="gg-page gap-4 pb-16 pt-4">
            {counts && entries.length ? (
              <View className="gap-2">
                <View className="flex-row items-center gap-3">
                  <PrintSticker name="invite" size={38} />
                  <Text className="min-w-0 flex-1 text-h2 text-text-primary" accessibilityRole="header">
                    {countOf(counts.waiting, "person", "people")} waiting
                  </Text>
                </View>
                <Text className="text-body text-text-secondary">
                  {counts.accepted ? `${countOf(counts.accepted, "person", "people")} from your list confirmed. ` : ""}
                  Contacts are deleted after a reply or within 30 days.
                </Text>
              </View>
            ) : null}
            {removeError ? <ProblemLine message={removeError} /> : null}
            {error && entries.length ? <NotFresh message={error} onRetry={() => void load()} /> : null}

            {entries.length ? (
              <>
                <View className="gg-card-flush">
                  {entries.map((entry, index) => (
                    <EntryLine
                      key={entry.id}
                      entry={entry}
                      divided={index > 0}
                      busy={removing !== null}
                      onRemove={() => setSelected(entry.id)}
                    />
                  ))}
                </View>
                {next ? (
                  <SecondaryButton
                    label={loadingMore ? "Loading…" : "Show more"}
                    disabled={loadingMore || status === "loading" || !!removing}
                    onPress={() => void useMemberInvite.getState().moreEntries()}
                  />
                ) : null}
              </>
            ) : status === "failed" ? (
              <ErrorState label="List not loaded" body={error ?? "GRIDGO could not read your member list."} onRetry={() => void load()} />
            ) : status === "ready" ? (
              <EmptyState
                illustration={<PrintSticker name="members" size={52} />}
                title="Nobody is waiting"
                body={
                  counts?.accepted
                    ? "See confirmed members in Members or invite more people."
                    : "People you invite will appear here until they confirm."
                }
                actionLabel="Upload member list"
                onAction={() => router.push(MEMBER_LIST_ROUTE)}
              />
            ) : (
              <SkeletonList count={3} />
            )}
          </View>
        </PartnerGate>
      </ScrollView>

      <ConfirmDialog
        visible={Boolean(asking)}
        question={`Take ${asking?.name ?? "this person"} off the list?`}
        body="GRIDGO will delete this contact. They can still use your link to request membership."
        confirmLabel="Take off the list"
        cancelLabel="Keep on the list"
        tone="destructive"
        onConfirm={() => {
          if (asking) void useMemberInvite.getState().removeEntry(asking);
          setSelected(null);
        }}
        onCancel={() => setSelected(null)}
      />
    </Screen>
  );
}

function EntryLine({ entry, divided, busy, onRemove }: { entry: MemberListEntry; divided: boolean; busy: boolean; onRemove: () => void }) {
  const colors = useThemeColors();
  const since = memberSinceLabel(entry.memberSince);
  const until = lastDay(entry.expiresAt);
  return (
    <View className={divided ? "flex-row items-center border-t border-outline-subtle py-1 pl-4 pr-1" : "flex-row items-center py-1 pl-4 pr-1"}>
      <View className="min-w-0 flex-1 gap-0.5 py-2">
        <Text className="text-body font-medium text-text-primary">
          {entry.name}
        </Text>
        <Text className="text-caption text-text-secondary">
          {entry.contact}
        </Text>
        <Text className="text-caption text-text-muted">
          {[since ? `Since ${since}` : null, until ? `kept until ${until}` : null].filter(Boolean).join(" · ")}
        </Text>
      </View>
      <Pressable
        onPress={onRemove}
        disabled={busy}
        accessibilityRole="button"
        accessibilityLabel={`Take ${entry.name} off the list`}
        className={busy ? "gg-disabled min-h-12 min-w-12 items-center justify-center" : "min-h-12 min-w-12 items-center justify-center"}
        style={({ pressed }) => (pressed ? { opacity: 0.6 } : undefined)}
      >
        <X size={18} color={colors.textSecondary} strokeWidth={2} aria-hidden />
      </Pressable>
    </View>
  );
}
