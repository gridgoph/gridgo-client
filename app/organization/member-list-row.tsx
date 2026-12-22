import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { Keyboard, Text, type TextInput, View } from "react-native";

import { EmptyState } from "@/components/EmptyState";
import { CheckboxRow } from "@/components/form/CheckboxRow";
import { FormField } from "@/components/form/FormField";
import { TextField } from "@/components/form/TextField";
import { FormScreen } from "@/components/FormScreen";
import { MemberListAccess, MemberSinceField, ProblemLine } from "@/components/organization/MemberParts";
import { PrimaryButton } from "@/components/PrimaryButton";
import { isCalendarDate, manilaToday } from "@/lib/calendarDay";
import { LIST_ROW_LIMIT, listContact } from "@/lib/memberListCsv";
import { MEMBER_LIST_ROUTE, pickFrom, pickProblem, pickValue, type MonthPick } from "@/lib/organizationMembers";
import { changedPerson, useMemberListDraft, type DraftRow } from "@/store/memberListDraft";

/**
 * One person on the member list: added by hand, changed, or fixed.
 *
 * A row GRIDGO sent back is checked again on its own before it counts as
 * fixed. A row not checked yet only has to be filled in.
 */
export default function MemberListRowScreen() {
  const { key } = useLocalSearchParams<{ key?: string }>();
  return (
    <FormScreen>
      <MemberListAccess>
        <RowEditor key={key} rowKey={key} />
      </MemberListAccess>
    </FormScreen>
  );
}

function RowEditor({ rowKey }: { rowKey?: string }) {
  const active = useRef(false);
  useFocusEffect(useCallback(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []));

  const row = useMemberListDraft((s) => s.rows.find((entry) => entry.key === rowKey));
  const reason = useMemberListDraft((s) => s.fixes.find((fix) => fix.key === rowKey)?.message);
  const step = useMemberListDraft((s) => s.step);
  const atLimit = useMemberListDraft((s) => s.rows.length >= LIST_ROW_LIMIT);

  // A stale edit must never open an empty Add screen or reuse another person's fields.
  const missing = rowKey !== undefined && !row;
  const full = !row && atLimit;
  if (missing || full || (step !== "choose" && !(step === "checked" && row && reason))) {
    return (
      <View className="gg-page pt-4">
        <EmptyState
          title={full ? "This list is full" : "Entry no longer available"}
          body={full ? `You can add up to ${LIST_ROW_LIMIT} people at a time.` : "Open your current list to continue."}
          actionLabel="Back to list"
          onAction={() => router.dismissTo(MEMBER_LIST_ROUTE)}
        />
      </View>
    );
  }
  return <PersonFields row={row} reason={reason} onFixed={() => { if (active.current) router.back(); }} />;
}

function PersonFields({ row, reason, onFixed }: { row?: DraftRow; reason?: string; onFixed: () => void }) {
  const fixing = useMemberListDraft((s) => s.fixing);
  const locked = useMemberListDraft((s) => s.checking || s.saving);
  const fixError = useMemberListDraft((s) => s.fixError);
  const nameInput = useRef<TextInput>(null);
  const contactInput = useRef<TextInput>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [name, setName] = useState(row?.name ?? "");
  const [contact, setContact] = useState(row?.contact ?? "");
  const [pick, setPick] = useState<MonthPick>(() => pickFrom(row?.memberSince));
  const [tried, setTried] = useState(false);

  useEffect(() => useMemberListDraft.setState({ fixError: null }), []);

  const busy = locked || fixing !== null;
  const askConsent = !!(reason && row && changedPerson(row, { name, contact }));
  const since = pickValue(pick);

  const submit = async () => {
    setTried(true);
    if (busy) return;
    if (!name.trim()) return nameInput.current?.focus();
    if (!contact.trim()) return contactInput.current?.focus();
    Keyboard.dismiss();
    if (!since || (askConsent && !confirmed)) return;
    const store = useMemberListDraft.getState();
    const next = {
      name: name.trim(),
      contact: listContact(contact),
      // A bad day in a CSV cannot be edited in a month picker.
      memberSince: row?.memberSince.startsWith(since) && isCalendarDate(row.memberSince) && row.memberSince <= manilaToday()
        ? row.memberSince : since,
    };
    if (!row) {
      if (store.add(next)) router.back();
    } else if (reason) {
      if (await store.fix(row.key, next, confirmed)) onFixed();
    } else {
      store.update(row.key, next);
      router.back();
    }
  };

  return (
    <View className="gg-page gap-4 pb-8 pt-4">
      <View className="gap-1">
        <Text className="text-h2 text-text-primary" accessibilityRole="header">
          {reason ? "Fix entry" : row ? "Edit person" : "Add a person"}
        </Text>
        {reason ? <ProblemLine message={reason} /> : null}
      </View>

      <FormField label="Name" error={tried && !name.trim() ? "Type their name." : null}>
        <TextField
          inputRef={nameInput}
          value={name}
          onChangeText={(text) => { setConfirmed(false); setName(text); }}
          returnKeyType="next"
          onSubmitEditing={() => contactInput.current?.focus()}
          accessibilityLabel="Name"
          autoCapitalize="words"
          maxLength={120}
          editable={!busy}
          invalid={tried && !name.trim()}
        />
      </FormField>

      <FormField
        label="Email or mobile"
        helper="Use their GRIDGO email or Philippine mobile."
        error={tried && !contact.trim() ? "Type their email or mobile number." : null}
      >
        <TextField
          inputRef={contactInput}
          value={contact}
          returnKeyType="done"
          onChangeText={(text) => { setConfirmed(false); setContact(text); }}
          accessibilityLabel="Email or mobile"
          autoCapitalize="none"
          autoCorrect={false}
          maxLength={254}
          editable={!busy}
          invalid={tried && !contact.trim()}
        />
      </FormField>

      <FormField
        label="Member since"
        error={tried ? pickProblem(pick) : null}
      >
        <MemberSinceField pick={pick} onChange={setPick} disabled={busy} />
      </FormField>

      <View className="gap-3">
        {askConsent ? (
          <CheckboxRow
            checked={confirmed}
            onChange={setConfirmed}
            disabled={busy}
            label="I have permission to share these corrected details with GRIDGO."
          />
        ) : null}
        {fixError && fixError !== reason ? <ProblemLine message={fixError} /> : null}
        <PrimaryButton
          label={busy ? "Checking…" : reason ? "Check this row" : row ? "Save change" : "Add to list"}
          disabled={busy || (askConsent && !confirmed)}
          onPress={() => void submit()}
        />
      </View>
    </View>
  );
}
