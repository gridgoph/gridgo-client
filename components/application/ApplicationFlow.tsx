import { router } from "expo-router";
import { PrintSticker } from "@/components/PrintSticker";
import { useEffect, useRef } from "react";
import { Keyboard, Text, type TextInput, View } from "react-native";

import {
  ChecklistProgress,
  CheckRow,
  ChoiceCard,
  ChoicePill,
  DocumentRow,
  PrivacyNote,
  ReviewBlock,
  ReviewRow,
  SentBackCard,
  StepShell,
} from "@/components/application/ApplicationParts";
import { OtpCodeStep } from "@/components/auth/OtpCodeStep";
import { ErrorState } from "@/components/ErrorState";
import { WhyWeAsk } from "@/components/legal/WhyWeAsk";
import { FormScreen } from "@/components/FormScreen";
import { LoadingOverlay } from "@/components/LoadingOverlay";
import { PrimaryButton } from "@/components/PrimaryButton";
import { RequestStepper } from "@/components/RequestStepper";
import { SecondaryButton } from "@/components/SecondaryButton";
import { SkeletonBlock, SkeletonLine } from "@/components/Skeleton";
import { StatusChip } from "@/components/StatusChip";
import { FormField } from "@/components/form/FormField";
import { TextField } from "@/components/form/TextField";
import { useServerDeadlineNow } from "@/hooks/useServerDeadlineNow";
import { holdUntilTime } from "@/lib/reschedule";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { CalendarDateField } from "@/components/form/CalendarDateField";
import { calendarDayFromPicker, localPickerDay } from "@/lib/calendarDay";
import type { ClientOrganization } from "@/lib/api";
import {
  accountProblems,
  BUSINESS_TYPES,
  documentProblems,
  DOCUMENT_PRIVACY,
  GOVERNMENT_ID_TYPES,
  governmentIdLabel,
  idCanHaveNoExpiry,
  manilaToday,
  personProblems,
  stepProblem,
  type ApplicationMode,
} from "@/lib/clientApplication";
import { currentChecklist, useClientApplication } from "@/store/clientApplication";
import { useSession } from "@/store/session";

/**
 * An organization or business application, a first-officer verification, or
 * an officer handover (gridgo-client#163, #164) — one stepped flow, because
 * all three are the same promise: a named, verified person answers for this
 * account.
 *
 * Written for a school officer on a phone between classes: one question per
 * step, every document said in the words on the paper, who can see the files
 * said before they are asked for, and nothing sent until Review has shown it
 * all back.
 */
export function ApplicationFlow({
  mode,
  organization = null,
  onDone,
}: {
  mode: ApplicationMode;
  organization?: ClientOrganization | null;
  onDone: () => void;
}) {
  const state = useClientApplication();
  const {
    steps,
    index,
    draft,
    showProblem,
    uploads,
    email,
    submitting,
    notice,
    loginEmail,
    prefill,
    sentBack,
    edit,
    editPerson,
    next,
    back,
    goTo,
    pickDocument,
    removeDocument,
    keepDocument,
    retryDocument,
    sendCode,
    setCode,
    verifyCode,
    submit,
  } = state;

  useEffect(() => {
    const { start, loadChecklist, loadPrevious, reset } = useClientApplication.getState();
    start({ mode, user: useSession.getState().user, organization });
    void loadChecklist();
    // A sent-back or waiting application comes back filled in (#187).
    void loadPrevious();
    return reset;
    // `organization` is read once, at the start, on purpose.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  // Each step opens at its heading, not wherever the last one was scrolled to.
  const scrollRef = useRef<{ scrollTo?: (opts: { y: number; animated?: boolean }) => void }>(null);
  useEffect(() => {
    scrollRef.current?.scrollTo?.({ y: 0, animated: false });
  }, [index]);

  const step = steps[index];
  const stepId = step?.id ?? "account";
  const last = index === steps.length - 1;
  const organizationTrack = mode !== "apply" || draft.accountType === "organization";
  const now = useServerDeadlineNow(email.expiresAt);
  const emailExpired = !!email.expiresAt && Date.parse(email.expiresAt) <= now;
  const emailVerified = email.phase === "verified" && !emailExpired;
  const emailUntil = holdUntilTime(email.expiresAt);
  const submitBy = emailUntil ? `Submit by ${emailUntil} (Manila time).` : "Submit before the code expires.";
  const needsCode = last && organizationTrack && !emailVerified;
  const checklist = currentChecklist(state);
  const today = manilaToday();
  const accountShown = showProblem && stepId === "account" ? accountProblems(draft) : {};
  const personShown =
    showProblem && stepId === "person"
      ? personProblems(draft.person, { organization: organizationTrack, today })
      : {};
  const documentsShown =
    showProblem && stepId === "documents" ? documentProblems(draft, checklist, sentBack) : {};
  const documentsMissing =
    showProblem && stepId === "documents"
      ? stepProblem("documents", draft, { mode, checklist, emailVerified: false, today, sentBack })
      : null;
  // A document sent back is needed again, even one the checklist calls optional.
  const needed = checklist.filter((item) => item.required || sentBack?.documents[item.key]);
  const requiredCount = needed.length;
  const requiredDone = needed.filter((item) => draft.documents[item.key]).length;
  const sentBackCount = checklist.filter((item) => sentBack?.documents[item.key]).length;
  // The ones Operations asked for again lead the list, straight under their words.
  const documentRows = sentBackCount
    ? [
        ...checklist.filter((item) => sentBack?.documents[item.key]),
        ...checklist.filter((item) => !sentBack?.documents[item.key]),
      ]
    : checklist;
  const officerWord = organizationTrack ? "officer" : "signatory";
  const currentOfficer = organization?.currentOfficer?.fullName ?? null;
  const reducedMotion = useReducedMotion();
  const yesterday = localPickerDay(today);
  yesterday.setDate(yesterday.getDate() - 1);
  const content = useRef<View>(null);
  const anchors = useRef<Record<string, View | null>>({});
  const dateOfBirth = useRef<TextInput>(null);
  const address = useRef<TextInput>(null);
  const mobile = useRef<TextInput>(null);
  const school = useRef<TextInput>(null);
  const nature = useRef<TextInput>(null);
  const adviser = useRef<TextInput>(null);
  const studentExpiry = useRef<TextInput>(null);

  function continueStep() {
    Keyboard.dismiss();
    next();
    if (!useClientApplication.getState().showProblem) return;
    const account = accountProblems(draft);
    const key = stepId === "account"
      ? ["businessType", "businessName", "school", "businessNature"].find((name) => account[name])
      : stepId === "person"
        ? Object.keys(personProblems(draft.person, { organization: organizationTrack, today }))[0]
        : documentRows.find(({ key, required }) =>
          (!draft.documents[key] && (required || sentBack?.documents[key])) ||
          (draft.documents[key] && uploads[key]?.phase === "failed"))?.key;
    if (!key) return;
    // Wait for validation messages to change the measured positions.
    requestAnimationFrame(() => {
      const target = anchors.current[key];
      if (!content.current || !target) return;
      target.measureLayout(content.current, (_x, y) => {
        scrollRef.current?.scrollTo?.({ y: Math.max(0, y - 12), animated: !reducedMotion });
      }, () => undefined);
    });
  }

  const caseNow = useSession((s) => s.user?.approvalCase ?? null);
  // The read-back's words when it landed; the session's reason until then, or
  // from an API that has no read-back.
  const turnedDown =
    sentBack ??
    (caseNow?.kind === "business_client" && caseNow.status === "rejected"
      ? { reason: caseNow.rejectionReason?.trim() || null, documents: {} }
      : null);

  async function finish() {
    if (await submit()) onDone();
  }

  const primaryLabel = last
    ? submitting
      ? "Sending…"
      : mode === "handover"
        ? "Send for review"
        : "Send application"
    : "Continue";

  if (prefill !== "idle") {
    return (
      <FormScreen>
        <View className="gg-page gap-8 pb-16 pt-4">
          {prefill === "loading" ? (
            <View className="gap-4" accessibilityLabel="Loading what you sent before" accessible>
              <SkeletonBlock className="h-10 w-full" />
              <SkeletonBlock className="h-36 w-full" />
              <SkeletonLine width="w-2/3" height="h-6" />
              <SkeletonBlock className="h-14 w-full" />
              <SkeletonBlock className="h-14 w-full" />
            </View>
          ) : (
            <>
              <ErrorState
                label="Not loaded"
                body="Your earlier answers did not load. Check your connection and try again — nothing you sent is lost."
                onRetry={() => {
                  useClientApplication.setState({ prefill: "loading" });
                  void useClientApplication.getState().loadPrevious();
                }}
              />
              <SecondaryButton
                label="Fill it in again instead"
                onPress={() => useClientApplication.getState().startFresh()}
              />
            </>
          )}
        </View>
      </FormScreen>
    );
  }

  // The code box carries its own button; a second one under it would be two
  // primaries for one action.
  const codeOpen = stepId === "email" && (email.phase === "verifying" ||
    (!emailExpired && (email.phase === "sent" || (email.phase === "sending" && !!email.resendAfter))));

  return (
    <FormScreen
      scrollRef={scrollRef}
      overlay={
        <LoadingOverlay
          visible={submitting}
          label={mode === "handover" ? "Sending the new officer's details…" : "Sending your application…"}
          body="Operations checks every document before anything on the account changes."
        />
      }
    >
      <View ref={content} collapsable={false} className="gg-page gap-5 pb-8 pt-3">
        <RequestStepper steps={steps} currentIndex={index} />

        {/*
          Over every step where something can be fixed, so the client never has
          to remember what Operations asked while correcting it.
        */}
        {turnedDown && (stepId === "account" || stepId === "person" || stepId === "documents") ? (
          <SentBackCard sentBack={turnedDown} />
        ) : null}

        {stepId === "account" ? (
          <StepShell
            heading={
              mode === "first_officer"
                ? "Confirm your organization"
                : "Who is this account for?"
            }
            body={
              mode === "first_officer"
                ? "Organization approved. Verify the officer named on your invoices and statements."
                : "Operations checks this before the account changes. You keep ordering as you do now in the meantime."
            }
          >
            {mode === "apply" ? (
              <View className="gap-3" accessibilityRole="radiogroup">
                <ChoiceCard
                  label="Organization"
                  hint="A school organization, PTA or student council. One shared email signs in for it."
                  selected={draft.accountType === "organization"}
                  onPress={() => edit({ accountType: "organization" })}
                />
                <ChoiceCard
                  label="Business"
                  hint="A sole proprietor, partnership or corporation registered to trade."
                  selected={draft.accountType === "business"}
                  onPress={() => edit({ accountType: "business" })}
                />
              </View>
            ) : null}

            {draft.accountType === "business" && mode === "apply" ? (
              <FormField label="How is it registered?" fieldRef={(view) => { anchors.current.businessType = view; }} error={accountShown.businessType}>
                <View className="gap-3" accessibilityRole="radiogroup">
                  {BUSINESS_TYPES.map((option) => (
                    <ChoiceCard
                      key={option.value}
                      label={option.label}
                      hint={option.hint}
                      selected={draft.businessType === option.value}
                      onPress={() => edit({ businessType: option.value })}
                    />
                  ))}
                </View>
              </FormField>
            ) : null}

            <FormField
              label={organizationTrack ? "Organization name" : "Registered business name"}
              fieldRef={(view) => { anchors.current.businessName = view; }} error={accountShown.businessName}
              helper={
                organizationTrack
                  ? "As the school knows it. GRIDGO prints it on your invoices."
                  : "Exactly as it is on your BIR and DTI or SEC papers."
              }
            >
              <TextField
                value={draft.businessName}
                invalid={!!accountShown.businessName}
                onChangeText={(businessName) => edit({ businessName })}
                returnKeyType="next"
                onSubmitEditing={() => (organizationTrack ? school : nature).current?.focus()}
                placeholder={organizationTrack ? "Grade 10 PTA" : "Bautista Trading"}
                accessibilityLabel={organizationTrack ? "Organization name" : "Registered business name"}
                autoCapitalize="words"
              />
            </FormField>

            {organizationTrack ? (
              <FormField
                label="School"
                fieldRef={(view) => { anchors.current.school = view; }} error={accountShown.school}
                helper="Each organization at your school needs a unique name."
              >
                <TextField
                  value={draft.school}
                  invalid={!!accountShown.school}
                  onChangeText={(school) => edit({ school })}
                  inputRef={school}
                  returnKeyType="next"
                  onSubmitEditing={() => nature.current?.focus()}
                  placeholder="School name"
                  accessibilityLabel="School"
                  autoCapitalize="words"
                />
              </FormField>
            ) : null}

            <FormField
              label="What do you do?"
              fieldRef={(view) => { anchors.current.businessNature = view; }} error={accountShown.businessNature}
              helper="Describe your activities in one line."
            >
              <TextField
                value={draft.businessNature}
                invalid={!!accountShown.businessNature}
                onChangeText={(businessNature) => edit({ businessNature })}
                inputRef={nature}
                returnKeyType={organizationTrack ? "next" : "done"}
                onSubmitEditing={organizationTrack ? () => adviser.current?.focus() : undefined}
                placeholder={organizationTrack ? "School events" : "Merchandise"}
                accessibilityLabel="What do you do?"
                autoCapitalize="sentences"
              />
            </FormField>

            {organizationTrack ? (
              <FormField
                label="Faculty adviser's contact"
                optional
                helper="A name and number or email Operations can check with."
              >
                <TextField
                  value={draft.facultyAdviserContact}
                  onChangeText={(facultyAdviserContact) => edit({ facultyAdviserContact })}
                  inputRef={adviser}
                  placeholder="Name and contact"
                  accessibilityLabel="Faculty adviser's contact"
                />
              </FormField>
            ) : null}
          </StepShell>
        ) : null}

        {stepId === "person" ? (
          <StepShell
            heading={
              mode === "handover"
                ? "Who is the new officer?"
                : organizationTrack
                  ? "Who is the officer?"
                  : "Who signs for the business?"
            }
            body={
              mode === "handover"
                ? `Use the new officer’s ID. ${currentOfficer ?? "The current officer"} stays responsible until Operations approves the change. You can still order.`
                : organizationTrack
                  ? "Use the officer’s ID details. Their name appears on every invoice and statement."
                  : "Use the owner’s or authorised signatory’s ID details."
            }
          >
            <FormField label="Full name" fieldRef={(view) => { anchors.current.fullName = view; }} error={personShown.fullName}>
              <TextField
                returnKeyType="next"
                onSubmitEditing={() => dateOfBirth.current?.focus()}
                value={draft.person.fullName}
                invalid={!!personShown.fullName}
                onChangeText={(fullName) => editPerson({ fullName })}
                placeholder="Ana Marie Reyes"
                accessibilityLabel="Full name"
                autoCapitalize="words"
                textContentType="name"
              />
            </FormField>
            <FormField label="Date of birth" fieldRef={(view) => { anchors.current.dateOfBirth = view; }} error={personShown.dateOfBirth}>
              <CalendarDateField
                inputRef={dateOfBirth}
                maximumDay={calendarDayFromPicker(yesterday)}
                onNext={() => address.current?.focus()}
                value={draft.person.dateOfBirth}
                onChange={(dateOfBirth) => editPerson({ dateOfBirth })}
                invalid={!!personShown.dateOfBirth}
                accessibilityLabel="Date of birth"
              />
            </FormField>
            <View className="gap-2">
              <FormField label="Address" fieldRef={(view) => { anchors.current.address = view; }} error={personShown.address}>
                <TextField
                  value={draft.person.address}
                  invalid={!!personShown.address}
                  onChangeText={(address) => editPerson({ address })}
                  inputRef={address}
                  multiline
                  multilineMinHeight={72}
                  returnKeyType="next"
                  onSubmitEditing={() => mobile.current?.focus()}
                  placeholder="Address on ID"
                  accessibilityLabel="Address"
                  autoCapitalize="words"
                />
              </FormField>
              <WhyWeAsk>Only Operations checks this against your ID.</WhyWeAsk>
            </View>
            <View className="gap-2">
              <FormField label="Mobile number" fieldRef={(view) => { anchors.current.phone = view; }} error={personShown.phone}>
                <TextField
                  value={draft.person.phone}
                  invalid={!!personShown.phone}
                  onChangeText={(phone) => editPerson({ phone })}
                  placeholder="0917 123 4567"
                  accessibilityLabel="Mobile number"
                  inputRef={mobile}
                  keyboardType="phone-pad"
                  textContentType="telephoneNumber"
                  autoCorrect={false}
                />
              </FormField>
              <WhyWeAsk>For application questions from Operations.</WhyWeAsk>
            </View>

            <FormField label="Primary government ID" fieldRef={(view) => { anchors.current.governmentIdType = view; }} error={personShown.governmentIdType}>
              <View className="flex-row flex-wrap gap-2" accessibilityRole="radiogroup">
                {GOVERNMENT_ID_TYPES.map((option) => (
                  <ChoicePill
                    key={option.value}
                    label={option.label}
                    selected={draft.person.governmentIdType === option.value}
                    onPress={() =>
                      editPerson({
                        governmentIdType: option.value,
                        ...(option.canHaveNoExpiry ? {} : { governmentIdHasNoExpiry: false }),
                      })
                    }
                  />
                ))}
              </View>
            </FormField>

            {draft.person.governmentIdHasNoExpiry && idCanHaveNoExpiry(draft.person.governmentIdType) ? null : (
              <FormField label="ID valid until" fieldRef={(view) => { anchors.current.governmentIdExpiresOn = view; }} error={personShown.governmentIdExpiresOn}>
                <CalendarDateField
                  minimumDay={today}
                  onNext={organizationTrack ? () => studentExpiry.current?.focus() : undefined}
                  value={draft.person.governmentIdExpiresOn}
                  onChange={(governmentIdExpiresOn) => editPerson({ governmentIdExpiresOn })}
                  invalid={!!personShown.governmentIdExpiresOn}
                  accessibilityLabel="ID valid until"
                />
              </FormField>
            )}
            {idCanHaveNoExpiry(draft.person.governmentIdType) ? (
              <CheckRow
                label="This ID has no expiry date"
                checked={draft.person.governmentIdHasNoExpiry}
                onPress={() => editPerson({ governmentIdHasNoExpiry: !draft.person.governmentIdHasNoExpiry })}
              />
            ) : null}

            {organizationTrack ? (
              <FormField
                label="Student ID valid until"
                fieldRef={(view) => { anchors.current.studentIdExpiresOn = view; }} error={personShown.studentIdExpiresOn}
                helper="Use the date on your card or enrolment form."
              >
                <CalendarDateField
                  inputRef={studentExpiry}
                  minimumDay={today}
                  value={draft.person.studentIdExpiresOn}
                  onChange={(studentIdExpiresOn) => editPerson({ studentIdExpiresOn })}
                  invalid={!!personShown.studentIdExpiresOn}
                  accessibilityLabel="Student ID valid until"
                />
              </FormField>
            ) : null}

            <View ref={(view) => { anchors.current.confirm = view; }} collapsable={false} className="gap-2">
              <CheckRow
                label="The ID is the original and has not expired"
                hint="Use a photo or scan of the original card."
                checked={draft.person.originalId}
                onPress={() => editPerson({ originalId: !draft.person.originalId })}
              />
              <CheckRow
                label="These details match the ID exactly"
                checked={draft.person.detailsMatchId}
                onPress={() => editPerson({ detailsMatchId: !draft.person.detailsMatchId })}
              />
              {personShown.confirm ? (
                <Text accessibilityRole="alert" className="text-caption text-error">{personShown.confirm}</Text>
              ) : null}
            </View>
          </StepShell>
        ) : null}

        {stepId === "documents" ? (
          <StepShell
            heading={
              sentBackCount
                ? sentBackCount === 1
                  ? "Upload the document again"
                  : "Upload those documents again"
                : mode === "handover"
                  ? "New officer’s files"
                  : "Add your documents"
            }
            body={
              sentBackCount
                ? "Add the files Operations requested. Check the others before sending."
                : mode === "handover"
                ? "Use new copies in the officer’s name."
                : "Use a clear photo or PDF for each document."
            }
          >
            <PrivacyNote>{DOCUMENT_PRIVACY}</PrivacyNote>
            <ChecklistProgress done={requiredDone} total={requiredCount} />
            <View className="gap-3">
              {documentRows.map((item) => (
                <DocumentRow
                  key={item.key}
                  fieldRef={(view) => { anchors.current[item.key] = view; }}
                  item={item.key === "government_id" && draft.person.governmentIdType ? {
                    ...item, hint: `Photo or scan of the original, valid ${governmentIdLabel(draft.person.governmentIdType)}.`,
                  } : item}
                  uploaded={draft.documents[item.key]}
                  upload={uploads[item.key]}
                  missing={Boolean(documentsShown[item.key])}
                  sentBack={sentBack?.documents[item.key] ?? null}
                  onAdd={() => void pickDocument(item.key)}
                  onRemove={() => removeDocument(item.key)}
                  onKeep={() => keepDocument(item.key)}
                  onRetry={() => void retryDocument(item.key)}
                />
              ))}
            </View>
            <Text className="text-caption text-text-muted">JPEG, PNG, WebP or PDF, up to 20 MB each.</Text>
            {documentsMissing ? <Text className="text-body text-error">{documentsMissing}</Text> : null}
          </StepShell>
        ) : null}

        {stepId === "email" ? (
          codeOpen ? (
            <OtpCodeStep
              heading="Enter the code"
              body={`Check ${loginEmail} for your 6-digit code.${emailUntil ? ` Use it by ${emailUntil} (Manila time).` : ""}`}
              code={email.code}
              onChangeCode={setCode}
              onSubmit={() => void verifyCode()}
              onResend={() => void sendCode()}
              resendAfter={email.resendAfter}
              busy={email.phase === "verifying" || email.phase === "sending"}
              submitLabel="Verify email"
              busyLabel={email.phase === "sending" ? "Sending code…" : "Checking…"}
              error={email.error ? <Text accessibilityRole="alert" className="text-body text-error">{email.error}</Text> : null}
            />
          ) : (
            <StepShell
              heading={emailVerified ? "Email verified" : emailExpired ? "Code expired" : "Verify email"}
              body={
                emailVerified ? submitBy : emailExpired
                  ? "Your answers and files are still here. Request another code to continue."
                  : "We’ll send a 6-digit code to this address. You’ll have 10 minutes to submit."
              }
            >
              <EmailPanel email={loginEmail} />
              {email.error ? <Text accessibilityRole="alert" className="text-body text-error">{email.error}</Text> : null}
              {!emailVerified && !emailExpired ? (
                <Text className="text-caption text-text-secondary">To switch emails, edit Your details first.</Text>
              ) : null}
            </StepShell>
          )
        ) : null}

        {stepId === "review" ? (
          <StepShell
            heading="Check and send"
            body={
              mode === "handover"
                ? `New orders stay under ${currentOfficer ?? "the current officer"} until Operations approves ${draft.person.fullName.trim() || "the new officer"}.`
                : "Keep ordering as usual. Changes apply once Operations approves."
            }
          >
            {mode !== "handover" ? (
              <ReviewBlock title={organizationTrack ? "Organization" : "Business"} onEdit={() => goTo("account")}>
                <ReviewRow label="Name" value={draft.businessName.trim() || "—"} />
                {organizationTrack ? <ReviewRow label="School" value={draft.school.trim() || "—"} /> : null}
                {!organizationTrack ? (
                  <ReviewRow
                    label="Registered as"
                    value={BUSINESS_TYPES.find((option) => option.value === draft.businessType)?.label ?? "—"}
                  />
                ) : null}
                <ReviewRow label="What you do" value={draft.businessNature.trim() || "—"} />
                {organizationTrack && draft.facultyAdviserContact.trim() ? (
                  <ReviewRow label="Faculty adviser" value={draft.facultyAdviserContact.trim()} />
                ) : null}
              </ReviewBlock>
            ) : null}

            <ReviewBlock
              title={mode === "handover" ? "New officer" : organizationTrack ? "Officer" : "Signatory"}
              onEdit={() => goTo("person")}
            >
              <ReviewRow label="Full name" value={draft.person.fullName.trim() || "—"} />
              <ReviewRow label="Date of birth" value={draft.person.dateOfBirth || "—"} />
              <ReviewRow label="Address" value={draft.person.address.trim() || "—"} />
              <ReviewRow label="Mobile number" value={draft.person.phone.trim() || "—"} />
              <ReviewRow
                label="Government ID"
                value={`${governmentIdLabel(draft.person.governmentIdType)} · ${
                  draft.person.governmentIdHasNoExpiry && idCanHaveNoExpiry(draft.person.governmentIdType)
                    ? "no expiry date"
                    : `valid until ${draft.person.governmentIdExpiresOn || "—"}`
                }`}
              />
              {organizationTrack ? (
                <ReviewRow label="Student ID valid until" value={draft.person.studentIdExpiresOn || "—"} />
              ) : null}
            </ReviewBlock>

            <ReviewBlock title="Documents" onEdit={() => goTo("documents")}>
              {checklist
                .filter((item) => item.required || draft.documents[item.key] || sentBack?.documents[item.key])
                .map((item) => {
                  const file = draft.documents[item.key];
                  return (
                    <ReviewRow
                      key={item.key}
                      label={item.label}
                      value={
                        !file
                          ? "Not added"
                          : file.kept
                            ? `${file.name} (sent before)`
                            : sentBack?.documents[item.key]
                              ? `${file.name} (new)`
                              : file.name
                      }
                    />
                  );
                })}
            </ReviewBlock>

            {organizationTrack ? (
              <View className="gap-2">
                <Text className="text-caption text-text-secondary">Organization email</Text>
                <Text selectable className="text-body text-text-primary">{loginEmail || "—"}</Text>
                <View className="flex-row flex-wrap items-center gap-2">
                  {emailVerified ? (
                    <>
                      <StatusChip tone="success" label="Verified" icon="circle-check" />
                      <Text className="text-caption text-text-secondary">{submitBy}</Text>
                    </>
                  ) : (
                    <Text accessibilityRole="alert" className="text-body text-error">
                      {emailExpired ? "Code expired. Verify again to send." : "Verify your email to send."}
                    </Text>
                  )}
                </View>
              </View>
            ) : null}

            <Text className="text-caption text-text-muted">
              By sending, you confirm the documents are genuine and belong to the {officerWord} named above.
            </Text>
          </StepShell>
        ) : null}

        {notice ? (
          <Text
            accessibilityRole={notice.tone === "error" ? "alert" : undefined}
            className={notice.tone === "error" ? "text-body text-error" : "text-body text-text-secondary"}
          >
            {notice.message}
          </Text>
        ) : null}

        <View className="gap-3">
          {codeOpen ? null : stepId === "email" && email.phase === "sending" ? (
            <PrimaryButton label="Sending code…" disabled />
          ) : stepId === "email" && !emailVerified ? (
            <PrimaryButton label={emailExpired ? "Send new code" : "Send code"} onPress={() => void sendCode()} />
          ) : needsCode && !submitting ? (
            <PrimaryButton label="Verify email again" onPress={() => goTo("email")} />
          ) : last ? (
            <PrimaryButton label={primaryLabel} disabled={submitting} onPress={() => void finish()} />
          ) : (
            <PrimaryButton label={primaryLabel} onPress={continueStep} />
          )}
          {index > 0 ? <SecondaryButton label="Back" onPress={back} /> : null}
          {index === 0 ? <SecondaryButton label="Not now" onPress={() => router.back()} /> : null}
        </View>
      </View>
    </FormScreen>
  );
}

function EmailPanel({ email }: { email: string }) {
  return (
    <View className="gg-card gap-2">
      <View className="flex-row items-center gap-2">
        <PrintSticker name="email" size={28} />
        <Text className="min-w-0 flex-1 text-caption text-text-secondary">Organization sign-in email</Text>
      </View>
      <Text selectable className="text-body font-medium text-text-primary">{email || "—"}</Text>
    </View>
  );
}
