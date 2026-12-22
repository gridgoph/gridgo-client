import { router } from "expo-router";
import { ChevronLeft, ChevronRight, Pencil, X } from "lucide-react-native";
import { useEffect, useRef, useState } from "react";
import { ScrollView, Text, View } from "react-native";

import { ConfirmDialog } from "@/components/ConfirmDialog";
import { CheckboxRow } from "@/components/form/CheckboxRow";
import { MemberLabel, MemberListAccess, ProblemLine, TextButton } from "@/components/organization/MemberParts";
import { OrderDisclosure } from "@/components/OrderDisclosure";
import { Pressable } from "@/components/Pressable";
import { PrimaryButton } from "@/components/PrimaryButton";
import { PrintSticker } from "@/components/PrintSticker";
import { Screen } from "@/components/Screen";
import { SecondaryButton } from "@/components/SecondaryButton";
import { useMemberListFile } from "@/hooks/useMemberListFile";
import { useThemeColors } from "@/hooks/useTheme";
import { LIST_COLUMNS, LIST_ROW_LIMIT } from "@/lib/memberListCsv";
import { memberSinceLabel } from "@/lib/memberships";
import {
  countOf,
  inviteEvening,
  MEMBER_INVITE_ROUTE,
  MEMBER_LIST_ROW_ROUTE,
  MEMBER_WAITING_ROUTE,
  saveListLabel,
} from "@/lib/organizationMembers";
import { useMemberListDraft, type DraftRow } from "@/store/memberListDraft";
import { useOrganizationMembers } from "@/store/organizationMembers";

/** Choose → check → save. A check sends the list for validation, never an invite. */
export default function MemberListScreen() {
  const step = useMemberListDraft((s) => s.step);
  const scroll = useRef<ScrollView>(null);
  useEffect(
    () => () => {
      const draft = useMemberListDraft.getState();
      const nothingNew = draft.step === "checked" && !draft.totals.readyCount && !draft.fixes.length;
      if (draft.step === "saved" || nothingNew) draft.reset();
    },
    [],
  );

  return (
    <Screen edges={["bottom"]}>
      <ScrollView ref={scroll} className="gg-screen" key={step}>
        <MemberListAccess>
          <View className="gg-page gap-4 pb-8 pt-4">
            {step === "choose" ? (
              <Choose onLoaded={() => scroll.current?.scrollTo({ y: 0, animated: false })} />
            ) : step === "checked" ? <Checked /> : <Saved />}
          </View>
        </MemberListAccess>
      </ScrollView>
    </Screen>
  );
}

function Heading({ title, detail }: { title: string; detail?: string }) {
  return (
    <View className="gap-1" accessibilityLiveRegion="polite">
      <Text className="text-h2 text-text-primary" accessibilityRole="header">{title}</Text>
      {detail ? <Text className="text-body text-text-secondary">{detail}</Text> : null}
    </View>
  );
}

function Choose({ onLoaded }: { onLoaded: () => void }) {
  const rows = useMemberListDraft((s) => s.rows);
  const fileName = useMemberListDraft((s) => s.fileName);
  const consent = useMemberListDraft((s) => s.consent);
  const checking = useMemberListDraft((s) => s.checking);
  const error = useMemberListDraft((s) => s.error);
  const fileError = useMemberListDraft((s) => s.fileError);
  const label = useOrganizationMembers((s) => s.summary?.label ?? "your organization");
  const { choose, reading } = useMemberListFile();
  const [format, setFormat] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [review, setReview] = useState(false);
  const store = useMemberListDraft.getState();
  const busy = checking || reading;

  const pick = async () => {
    await choose();
    const next = useMemberListDraft.getState();
    if (next.rows !== rows && next.fileName && next.step === "choose") {
      setReview(false);
      onLoaded();
    }
  };

  const add = (
    <SecondaryButton
      label={rows.length ? "Add another person" : "Add one by one"}
      icon={<PrintSticker name="members" size={24} />}
      disabled={busy || rows.length >= LIST_ROW_LIMIT}
      onPress={() => router.push(MEMBER_LIST_ROW_ROUTE)}
    />
  );

  if (!rows.length) {
    return (
      <>
        <View className="flex-row items-center gap-3">
          <PrintSticker name="invite" size={44} />
          <View className="min-w-0 flex-1">
            <Heading title="Invite members" />
          </View>
        </View>
        <Text className="text-body text-text-secondary">
          Choose a CSV with up to {LIST_ROW_LIMIT} people. You can check it before inviting anyone.
        </Text>
        {fileError ? <ProblemLine message={fileError} /> : null}
        <View className="gap-2">
          <PrimaryButton label={reading ? "Opening…" : "Choose file"} disabled={reading} busy={reading} onPress={() => void pick()} />
          {add}
        </View>
        <View className="gap-2">
          <OrderDisclosure
            title="CSV example"
            summary={LIST_COLUMNS.join(", ")}
            icon="document"
            open={format}
            onToggle={() => setFormat((open) => !open)}
          />
          {format ? (
            <View className="gg-panel gap-2">
              <Text className="text-caption text-text-secondary">Start with these three column names, then add one person per row.</Text>
              <Text selectable className="text-body text-text-primary">
                {LIST_COLUMNS.join(",")}{"\n"}Sample Member,sample@example.com,Aug 2024
              </Text>
            </View>
          ) : null}
        </View>
        <View className="gap-2 pt-2">
          <Text className="text-caption font-medium text-text-muted">What members see</Text>
          <Text className="text-body-lg font-medium text-text-primary">Are you a member of {label}?</Text>
          <Text className="text-body text-text-secondary">They confirm to join with the date from your list.</Text>
          <MemberLabel label={label} />
        </View>
      </>
    );
  }

  return (
    <>
      <View className="gap-1">
        <View className="flex-row flex-wrap items-center justify-between gap-x-2">
          <Heading title={countOf(rows.length, "person", "people")} />
          <TextButton label="Clear list" disabled={busy} tone="error" onPress={() => setClearing(true)} />
        </View>
        {fileName ? <Text className="text-caption text-text-secondary">{fileName}</Text> : null}
      </View>
      {rows.length > 3 ? (
        <OrderDisclosure
          title="Review people"
          summary="Edit names, contacts or dates"
          icon="members"
          open={review}
          onToggle={() => setReview((open) => !open)}
        />
      ) : null}
      {rows.length <= 3 || review ? <People rows={rows} disabled={busy} /> : null}
      <View className="gap-2">
        {add}
        <SecondaryButton label={reading ? "Opening…" : "Choose a different file"} disabled={busy} busy={reading} onPress={() => void pick()} />
        {fileError ? <ProblemLine message={fileError} /> : null}
      </View>
      <CheckboxRow
        checked={consent}
        onChange={store.setConsent}
        disabled={busy}
        label="Members agreed to share their names and contacts with GRIDGO."
        hint="Contacts are used only for this invite, then deleted."
      />
      {error ? <ProblemLine message={error} /> : null}
      <View className="gap-2">
        <PrimaryButton label={checking ? "Checking…" : "Check list"} busy={checking} disabled={busy || !consent} onPress={() => void store.check()} />
        <Text className="text-center text-caption text-text-secondary">No invites until you save.</Text>
      </View>
      <ConfirmDialog
        visible={clearing}
        question={`Clear ${countOf(rows.length, "person", "people")} from this list?`}
        body="You’ll lose your edits and any names you typed."
        confirmLabel="Clear list"
        cancelLabel="Keep list"
        tone="destructive"
        onConfirm={() => {
          setClearing(false);
          setReview(false);
          store.reset();
        }}
        onCancel={() => setClearing(false)}
      />
    </>
  );
}

const PAGE_SIZE = 5;

/** Keep long lists bounded even with large text. Fixes retain the original row number. */
function People({ rows, disabled, problems }: { rows: DraftRow[]; disabled: boolean; problems?: Map<string, string> }) {
  const colors = useThemeColors();
  const [page, setPage] = useState(0);
  const [removing, setRemoving] = useState<string | null>(null);
  const entries = rows.map((row, i) => ({ row, index: i + 1 })).filter(({ row }) => !problems || problems.has(row.key));
  const start = Math.max(0, Math.min(page, Math.ceil(entries.length / PAGE_SIZE) - 1)) * PAGE_SIZE;
  const end = Math.min(start + PAGE_SIZE, entries.length);
  const pending = entries.find(({ row }) => row.key === removing);
  const nameOf = (row: DraftRow) => row.name.trim() || row.contact.trim() || "Unnamed person";

  return (
    <View className="gap-1">
      {entries.length > PAGE_SIZE ? (
        <View className="flex-row items-center justify-between">
          <Pressable className="min-h-12 min-w-12 items-center justify-center" accessibilityRole="button" accessibilityLabel="Previous people"
            disabled={!start} accessibilityState={{ disabled: !start }} onPress={() => setPage(start / PAGE_SIZE - 1)}>
            <ChevronLeft size={22} color={start ? colors.textPrimary : colors.textMuted} aria-hidden />
          </Pressable>
          <Text className="shrink text-center text-body text-text-secondary" accessibilityLiveRegion="polite">{start + 1}–{end} of {entries.length}</Text>
          <Pressable className="min-h-12 min-w-12 items-center justify-center" accessibilityRole="button" accessibilityLabel="Next people"
            disabled={end === entries.length} accessibilityState={{ disabled: end === entries.length }} onPress={() => setPage(start / PAGE_SIZE + 1)}>
            <ChevronRight size={22} color={end < entries.length ? colors.textPrimary : colors.textMuted} aria-hidden />
          </Pressable>
        </View>
      ) : null}
      <View className="gg-card-flush">
        {entries.slice(start, end).map(({ row, index }, i) => {
          const name = nameOf(row);
          const problem = problems?.get(row.key);
          const since = memberSinceLabel(row.memberSince) ?? row.memberSince;
          const detail = [row.contact || "No contact", since].filter(Boolean).join(" · ");
          return (
            <View key={row.key} className={i ? "flex-row items-center border-t border-outline-subtle" : "flex-row items-center"}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`${problem ? "Fix" : "Edit"} ${name}, row ${index}. ${detail}${problem ? ". " + problem : ""}`}
                disabled={disabled}
                onPress={() => router.push({ pathname: MEMBER_LIST_ROW_ROUTE, params: { key: row.key } })}
                className="min-h-12 min-w-0 flex-1 flex-row items-center gap-2 py-3 pl-3"
                style={({ pressed }) => ({ opacity: pressed || disabled ? 0.6 : 1 })}
              >
                <View className="min-w-0 flex-1 gap-1">
                  <Text className="text-body font-semibold text-text-primary">{name}</Text>
                  <Text className="text-caption text-text-secondary">{detail}</Text>
                  {problem ? <Text className="text-caption text-error">{problem}</Text> : null}
                </View>
                {problem ? <Text className="text-button text-text-primary">Fix</Text> : <Pencil size={17} color={colors.textSecondary} aria-hidden />}
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Take ${name} off the list, row ${index}`}
                disabled={disabled}
                onPress={() => setRemoving(row.key)}
                className="min-h-12 min-w-12 items-center justify-center"
              >
                <X size={18} color={colors.textSecondary} aria-hidden />
              </Pressable>
            </View>
          );
        })}
      </View>
      <ConfirmDialog
        visible={!!pending}
        question={pending ? `Remove ${nameOf(pending.row)}?` : ""}
        body={`Only row ${pending?.index} will be removed from this draft.`}
        confirmLabel="Remove"
        cancelLabel="Keep person"
        tone="destructive"
        onConfirm={() => {
          if (pending) useMemberListDraft.getState().drop(pending.row.key);
          setRemoving(null);
        }}
        onCancel={() => setRemoving(null)}
      />
    </View>
  );
}

function Checked() {
  const rows = useMemberListDraft((s) => s.rows);
  const fixes = useMemberListDraft((s) => s.fixes);
  const { readyCount, emailCount, mobileCount, alreadyListedCount } = useMemberListDraft((s) => s.totals);
  const saving = useMemberListDraft((s) => s.saving);
  const fixing = useMemberListDraft((s) => s.fixing);
  const error = useMemberListDraft((s) => s.error);
  const consent = useMemberListDraft((s) => s.consent);
  const store = useMemberListDraft.getState();
  const busy = saving || !!fixing;
  const issues = fixes.length;
  const title = readyCount ? `${countOf(readyCount, "person", "people")} ready` : issues ? "Check these entries" : "No new contacts";

  return (
    <>
      <Heading
        title={title}
        detail={issues ? `${countOf(issues, "row needs", "rows need")} a fix.${readyCount ? " Only ready entries will be saved." : ""}` : undefined}
      />
      {readyCount ? (
        <View className="flex-row flex-wrap gap-3">
          <Count label="With an email" name="Email" value={emailCount} />
          <Count label="With a mobile number" name="Mobile" value={mobileCount} />
        </View>
      ) : null}
      {alreadyListedCount ? (
        <Text className="text-body text-text-secondary">{alreadyListedCount} already listed. GRIDGO skips these contacts.</Text>
      ) : null}
      {issues ? <People rows={rows} problems={new Map(fixes.map((fix) => [fix.key, fix.message]))} disabled={busy} /> : null}
      {readyCount ? (
        <View className="gap-2">
          <Text className="text-body text-text-primary">People join only after they confirm.</Text>
          {emailCount ? (
            <Text className="text-caption text-text-secondary">People without GRIDGO get an invite by email {inviteEvening()} (Manila time).</Text>
          ) : null}
          {mobileCount ? <Text className="text-caption text-text-secondary">Mobile contacts confirm in the app. No texts are sent.</Text> : null}
          {!consent ? (
            <CheckboxRow checked={false} onChange={store.setConsent} disabled={busy} label="Members agreed to share their names and contacts with GRIDGO." />
          ) : null}
        </View>
      ) : null}
      {error ? <ProblemLine message={error} /> : null}
      <View className="gap-2">
        {readyCount ? (
          <PrimaryButton
            label={saving ? "Saving…" : saveListLabel(readyCount)}
            busy={saving}
            disabled={busy || !consent}
            onPress={() => void store.save()}
          />
        ) : !issues && alreadyListedCount ? (
          <PrimaryButton label="See who is waiting" onPress={() => router.dismissTo(MEMBER_WAITING_ROUTE)} />
        ) : null}
        <SecondaryButton label="Back to the list" disabled={busy} onPress={store.backToChoose} />
      </View>
    </>
  );
}

function Count({ label, name, value }: { label: string; name: string; value: number }) {
  return (
    <View
      className="min-w-24 flex-1 flex-row flex-wrap items-center justify-between gap-x-2 rounded-field bg-surface-variant px-3 py-2"
      accessible
      accessibilityLabel={`${label}: ${value}.`}
    >
      <Text className="text-body text-text-secondary">{name}</Text>
      <Text className="text-h3 text-text-primary">{value}</Text>
    </View>
  );
}

function Saved() {
  const saved = useMemberListDraft((s) => s.savedCount);
  const emails = useMemberListDraft((s) => s.savedEmailCount);
  const skipped = useMemberListDraft((s) => s.skippedCount);
  const left = useMemberListDraft((s) => s.fixes.length);

  return (
    <>
      <PrintSticker name="members" size={48} />
      <Heading
        title={saved ? `${countOf(saved, "person", "people")} saved` : "No new contacts"}
        detail={saved ? "They’re on your list, not members yet. They confirm in GRIDGO or use your link or QR." : undefined}
      />
      {emails ? (
        <Text className="text-body text-text-secondary">
          People without GRIDGO get an email invite {inviteEvening()} (Manila time) and one reminder a week later.
        </Text>
      ) : null}
      {skipped ? <Text className="text-body text-text-secondary">{skipped} already listed. No duplicate invites.</Text> : null}
      {left ? (
        <View className="gg-panel gap-3">
          <Text className="text-body-lg font-medium text-text-primary">{countOf(left, "row was", "rows were")} left out</Text>
          <SecondaryButton label={left === 1 ? "Fix this row" : "Fix these rows"} onPress={useMemberListDraft.getState().fixRest} />
        </View>
      ) : null}
      <View className="gap-2">
        <PrimaryButton label="Done" onPress={() => router.dismissTo(MEMBER_INVITE_ROUTE)} />
        <SecondaryButton label="See who is waiting" onPress={() => router.dismissTo(MEMBER_WAITING_ROUTE)} />
      </View>
    </>
  );
}
