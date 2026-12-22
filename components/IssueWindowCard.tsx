import { ChevronDown } from "lucide-react-native";
import { useCallback, useEffect, useRef, useState } from "react";
import { Text, View } from "react-native";
import { Pressable } from "@/components/Pressable";

import { ConfirmDialog } from "@/components/ConfirmDialog";
import { FormField } from "@/components/form/FormField";
import { OptionPicker } from "@/components/form/OptionPicker";
import { TextField } from "@/components/form/TextField";
import { PrimaryButton } from "@/components/PrimaryButton";
import { SecondaryButton } from "@/components/SecondaryButton";
import { ErrorState } from "@/components/ErrorState";
import { EvidencePhotoList } from "@/components/EvidencePhotoList";
import { IssueWindowCountdown } from "@/components/IssueWindowCountdown";
import { PrintSticker } from "@/components/PrintSticker";
import { StatusChip } from "@/components/StatusChip";
import { RELEASE_CONFIRMATION } from "@/lib/heldPayment";
import { serverClockKnown, serverNow } from "@/lib/serverClock";
import { useThemeColors } from "@/hooks/useTheme";
import type { Issue, Order } from "@/lib/api";
import * as api from "@/lib/api";
import { userFacingError } from "@/lib/copy";
import { storedFileIds, type ImageUpload } from "@/lib/imageUpload";
import { formatRelativeTime } from "@/lib/relativeTime";
import {
  checkIssueDescription,
  checkProblemPhotos,
  CLOSE_AS_FINE_BODY,
  CLOSE_AS_FINE_FAILED,
  DEFAULT_ISSUE_WINDOW_HOURS,
  issueDecisionView,
  issueKindLabel,
  issueWindowOpenedAt,
  ISSUE_KINDS,
  MAX_PROBLEM_PHOTOS,
  MIN_ISSUE_DESCRIPTION,
  openOrderIssue,
  PROBLEM_OUTCOME_COPY,
  PROBLEM_PHOTO_MAX_MIB,
  summarizeIssueWindow,
  type IssueKind,
} from "@/lib/issueWindow";
import { useProblemReport } from "@/store/problemReport";
import { useSurvey } from "@/store/survey";

const NO_PHOTOS: ImageUpload[] = [];

type Props = {
  order: Order;
  /** The order after the client closes it as fine. */
  onUpdated: (order: Order) => void;
  /** Read the order again after expiry or a report changes the payment hold. */
  onRefresh?: () => void;
  /** Bring the outcome into view when a tall editor collapses. */
  onReported?: () => void;
};

/**
 * The material-issue window, with both of its endings.
 *
 * Held payments have their own release clock. Legacy orders use the
 * platform setting from `GET /settings`. The window really
 * expires under v2 — the platform stamps the expiry on the order and closes it
 * when it passes — so the time left is a fact worth showing, next to how long
 * ago the job arrived.
 *
 * The card's one yellow control is "Everything is fine": the client confirms
 * the order arrived as agreed, the job closes now, and the screen becomes the
 * finished job. Reporting a problem is the quieter second choice, and takes
 * the yellow only once its form is open — the screen never carries two.
 *
 * A report carries the problem's type, the client's words and at least one
 * photo. GRIDGO gathers the rest of the case itself — the approved details,
 * the file, printing and delivery checks — but that bundle is Operations'
 * only: the card says it happens and never shows or asks for any of it.
 */
export function IssueWindowCard(props: Props) {
  return <IssueForm key={props.order.id} {...props} />;
}

function IssueForm({ order, onUpdated, onRefresh, onReported }: Props) {
  const [issues, setIssues] = useState<Issue[] | null>(null);
  const [windowHours, setWindowHours] = useState(DEFAULT_ISSUE_WINDOW_HOURS);
  const [loadFailed, setLoadFailed] = useState(false);
  const [opened, setOpened] = useState(false);
  /*
    The survey's "Report a problem with this order" lands here rather than on
    a second form: the ask opens this one, and answering it — sending,
    cancelling — clears the ask.
  */
  const reportAsked = useSurvey((state) => state.reportIntent === order.id);
  const clearReport = useSurvey((state) => state.clearReport);
  const open = opened || reportAsked;
  const setOpen = (next: boolean) => {
    setOpened(next);
    if (!next && useSurvey.getState().reportIntent === order.id) clearReport();
  };
  const [kind, setKind] = useState<IssueKind>("material_quality");
  const [description, setDescription] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [closingAsFine, setClosingAsFine] = useState(false);
  const [showConsequences, setShowConsequences] = useState(false);
  const colors = useThemeColors();
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);
  const [error, setError] = useState<string | null>(null);
  // Another order's photos are never this report's.
  const photos = useProblemReport((state) => (state.orderId === order.id ? state.photos : NO_PHOTOS));
  const picking = useProblemReport((state) => state.orderId === order.id && state.picking);
  const addPhoto = useProblemReport((state) => state.addPhoto);
  const removePhoto = useProblemReport((state) => state.removePhoto);
  const retryPhoto = useProblemReport((state) => state.retryPhoto);

  const payment = order.heldPayment;
  // Only the countdown needs to tick. It tells the form when this deadline passes.
  const [elapsedDue, setElapsedDue] = useState<number | null>(null);
  const disputed = payment?.status === "disputed";
  const expiresAt = payment?.releaseDueAt ?? order.issueWindowExpiresAt;
  const hours = payment ? 24 : windowHours;
  const due = Date.parse(expiresAt ?? "");
  const elapsed = elapsedDue === due || (serverClockKnown() && serverNow().getTime() >= due);
  const request = useRef<symbol | null>(null);
  const load = useCallback(async () => {
    const token = Symbol();
    request.current = token;
    try {
      const list = await api.listIssues(order.id);
      if (token !== request.current) return;
      setIssues(list);
      setLoadFailed(false);
    } catch {
      if (token === request.current) setLoadFailed(true);
      return;
    }
    if (payment?.status) return;
    // The window's length is Operations' to change. A failure here only costs
    // the wording, so it falls back rather than blocking the report.
    try {
      const settings = await api.getSettings();
      if (token === request.current) setWindowHours(settings.issueWindowHours);
    } catch {
      // Keep the default wording.
    }
  }, [order.id, payment?.status]);

  useEffect(() => {
    void (async () => { await load(); })();
    return () => { request.current = null; };
  }, [load]);

  const openIssue = openOrderIssue(issues ?? [], order.id);
  const openedAt = order.issueWindowOpenedAt ?? issueWindowOpenedAt(order.timeline);
  const status = summarizeIssueWindow({
    state: order.state,
    openedAt,
    expiresAt,
    windowHours: hours,
    hasOpenIssue: disputed || Boolean(openIssue),
    pickup: order.fulfillmentMode === "pickup",
    held: payment?.status === "held",
    elapsedOnServer: elapsed,
    now: serverNow(),
  });
  const canAct = issues !== null && !loadFailed && status.canReport && (!payment || payment.status === "held");
  const editing = canAct && open;
  const check = checkIssueDescription(description);
  const photoProblem = checkProblemPhotos(photos);
  const decision = issueDecisionView(openIssue?.faultDecision);
  const hasDeadline =
    order.state === "issue_window_open" && Number.isFinite(due) && (!payment || payment.status === "held") && !openIssue;
  const liveClock = hasDeadline && !elapsed;

  // An order opened from Alerts may already be past the deadline. In that
  // case there is no mounted countdown to request the latest order. Use the
  // same refresh for that case and a live expiry, even if a read renders a
  // new callback while the server still reports the old state.
  const refreshedDue = useRef<number | null>(null);
  useEffect(() => {
    if (!hasDeadline || !elapsed || !onRefresh || refreshedDue.current === due) return;
    refreshedDue.current = due;
    onRefresh();
  }, [hasDeadline, elapsed, due, onRefresh]);

  const beginAction = () => {
    if (sending.current) return false;
    if (!canAct || (serverClockKnown() && serverNow().getTime() >= due)) {
      onRefresh?.();
      return false;
    }
    sending.current = true;
    setBusy(true);
    setError(null);
    return true;
  };

  const closeAsFine = async () => {
    if (!beginAction()) return;
    try {
      const updated = await api.confirmDelivery(order.id);
      if (updated.id !== order.id) throw new Error("Unexpected order");
      setClosingAsFine(false);
      onUpdated(updated);
    } catch (e) {
      onRefresh?.();
      if (e instanceof api.ApiError && e.message === "issue_open") void load();
      setClosingAsFine(false);
      setError(
        userFacingError(e, CLOSE_AS_FINE_FAILED),
      );
    } finally {
      sending.current = false;
      setBusy(false);
    }
  };

  const submit = async () => {
    if (!check.ok || photoProblem || picking || !beginAction()) return;
    const draft = useProblemReport.getState();
    if (draft.orderId !== order.id || draft.photos !== photos) {
      sending.current = false;
      setBusy(false);
      setConfirming(false);
      setError("Your photos changed. Check them and try again.");
      return;
    }
    try {
      const { issue } = await api.reportIssue(order.id, {
        problemType: kind,
        description: description.trim(),
        photoFileIds: storedFileIds(photos),
      });
      setConfirming(false);
      setOpen(false);
      setDescription("");
      const latest = useProblemReport.getState();
      if (latest.generation === draft.generation && latest.photos === photos) latest.reset();
      // A stale issues read must never re-enable release after a successful POST.
      request.current = null;
      setIssues([issue]);
      setLoadFailed(false);
      onReported?.();
      onRefresh?.();
    } catch (e) {
      onRefresh?.();
      if (e instanceof api.ApiError && e.message === "issue_already_open") void load();
      if (e instanceof api.ApiError && e.message === "issue_window_closed" && Number.isFinite(due)) setElapsedDue(due);
      setConfirming(false);
      setError(
        userFacingError(
          e,
          "The report did not reach Operations. Check your connection and send it again.",
        ),
      );
    } finally {
      sending.current = false;
      setBusy(false);
    }
  };

  return (
    <View className="gg-card gap-4">
      <View className="gap-2">
        {/* Only when this says something the order's own state chip does not:
            that a report is already under review, or that the window has
            closed. "Issue window open" is already up in the header. */}
        {openIssue || disputed ? (
          <StatusChip tone="info" label="Issue under review" icon="clock" />
        ) : !status.canReport && !elapsed ? (
          <StatusChip tone="neutral" label="Issue window closed" icon="circle-check" />
        ) : null}
        {/* While the window is open and the order says when it closes, the
            time left leads the card, live (report 5A28D524). An older payload
            without the expiry keeps the one-line caption under the copy. */}
        {editing ? (
          <View className="flex-row items-center gap-2" accessibilityRole="header">
            <PrintSticker name="photo" size={28} />
            <Text className="min-w-0 flex-1 text-h3 text-text-primary">Report a problem</Text>
          </View>
        ) : null}
        {liveClock ? (
          <View className={editing ? "" : "pb-2"}>
            <IssueWindowCountdown
              compact={editing}
              openedAt={openedAt}
              expiresAt={expiresAt}
              windowHours={hours}
              elapsedLabel={status.elapsedLabel}
              onElapsed={() => {
                if (serverClockKnown() && serverNow().getTime() >= due) setElapsedDue(due);
                else onRefresh?.();
              }}
            />
          </View>
        ) : null}
        {!editing ? <Text className="text-h3 text-text-primary">{status.headline}</Text> : null}
        {/* Once Operations has a finding, it is the answer the detail promised. */}
        {decision || editing ? null : <Text className="text-body text-text-secondary">{status.detail}</Text>}
        {elapsed && !openIssue && onRefresh ? <SecondaryButton label="Refresh" onPress={onRefresh} /> : null}
        {status.consequences && !editing && !decision && !openIssue ? (
          <View className="gap-1">
            <Pressable
              onPress={() => setShowConsequences((shown) => !shown)}
              accessibilityRole="button"
              accessibilityState={{ expanded: showConsequences }}
              accessibilityLabel="What happens next"
              className="gg-touch max-w-full flex-row items-center gap-1 self-start"
              hitSlop={8}
              style={({ pressed }) => (pressed ? { opacity: 0.7 } : undefined)}
            >
              <Text className="shrink text-body font-medium text-text-primary">What happens next</Text>
              <View style={showConsequences ? { transform: [{ rotate: "180deg" }] } : undefined}>
                <ChevronDown size={16} color={colors.textSecondary} strokeWidth={2} aria-hidden />
              </View>
            </Pressable>
            {showConsequences ? (
              <Text className="text-caption text-text-muted">{status.consequences}</Text>
            ) : null}
          </View>
        ) : null}
        {!payment && !liveClock && !openIssue && !elapsed && (status.elapsedLabel || status.remainingLabel) ? (
          <Text className="text-caption text-text-muted">
            {[status.elapsedLabel, status.remainingLabel].filter(Boolean).join(" · ")}
          </Text>
        ) : null}
      </View>

      {openIssue ? (
        <View className="gg-panel gap-2">
          <Text className="text-caption text-text-muted">
            {issueKindLabel(openIssue.kind)} · reported {formatRelativeTime(openIssue.createdAt)}
          </Text>
          <Text className="text-body text-text-primary">{openIssue.description}</Text>
          {openIssue.photoFileIds?.length ? (
            <Text className="text-caption text-text-muted">
              {openIssue.photoFileIds.length === 1 ? "1 photo sent" : `${openIssue.photoFileIds.length} photos sent`}
            </Text>
          ) : null}
        </View>
      ) : null}

      {decision ? (
        <View className="gg-panel gap-1" accessibilityLiveRegion="polite">
          <Text className="text-caption text-text-muted">Operations&apos; finding</Text>
          <Text className="text-body-lg font-medium text-text-primary">{decision.headline}</Text>
          {decision.reason ? <Text className="text-body text-text-secondary">{decision.reason}</Text> : null}
        </View>
      ) : null}

      {loadFailed ? (
        <ErrorState
          label="Could not check"
          body="Check existing reports before confirming this order or sending a new one."
          onRetry={() => void load()}
        />
      ) : null}

      {!issues && !loadFailed && !disputed ? (
        <Text accessibilityRole="progressbar" className="text-body text-text-secondary">Checking reports…</Text>
      ) : null}
      {error ? <ErrorState label="Not done" body={error} /> : null}

      {canAct && !open ? (
        <View className="gap-3">
          <PrimaryButton
            label={payment ? "Got it" : "Everything is fine"}
            disabled={busy}
            onPress={() => setClosingAsFine(true)}
          />
          <SecondaryButton
            label="Report a problem"
            disabled={busy}
            onPress={() => {
              setError(null);
              setOpen(true);
            }}
          />
        </View>
      ) : null}

      {editing ? (
        <View className="gap-4">
          <FormField label="Issue type">
            <OptionPicker
              title="What is wrong?"
              accessibilityLabel="Type of issue"
              value={kind}
              disabled={busy}
              options={ISSUE_KINDS.map((option) => ({
                value: option.value,
                label: option.label,
                hint: option.hint,
              }))}
              onChange={(value) => setKind(value as IssueKind)}
              placeholder="Choose what went wrong"
            />
          </FormField>

          <FormField
            label="Describe it"
            helper="Operations and your supplier can read this."
            error={description.length > 0 && !check.ok ? check.reason : null}
          >
            <TextField
              value={description}
              onChangeText={setDescription}
              editable={!busy}
              placeholder={`At least ${MIN_ISSUE_DESCRIPTION} characters`}
              accessibilityLabel="Describe the issue"
              multiline
              maxLength={500}
            />
          </FormField>

          <FormField
            label="Photos"
            helper={`1–${MAX_PROBLEM_PHOTOS} photos · JPEG, PNG or WebP · ${PROBLEM_PHOTO_MAX_MIB} MB each. Only you and Operations see them.`}
          >
            <EvidencePhotoList
              photos={photos}
              max={MAX_PROBLEM_PHOTOS}
              disabled={busy || picking}
              onAdd={() => void addPhoto(order.id)}
              onRemove={removePhoto}
              onRetry={retryPhoto}
            />
          </FormField>

          <Text className="text-caption text-text-muted">{PROBLEM_OUTCOME_COPY}</Text>
          {check.ok && photoProblem ? <Text className="text-caption text-text-muted">{photoProblem}</Text> : null}

          <PrimaryButton
            label="Review report"
            disabled={!check.ok || Boolean(photoProblem) || picking || busy}
            onPress={() => setConfirming(true)}
          />
          <SecondaryButton
            label="Cancel"
            disabled={busy}
            onPress={() => {
              setOpen(false);
              setError(null);
            }}
          />
        </View>
      ) : null}

      <ConfirmDialog
        visible={canAct && closingAsFine}
        question={`Close ${order.title} as fine?`}
        body={payment ? RELEASE_CONFIRMATION : CLOSE_AS_FINE_BODY}
        confirmLabel="Yes, everything is fine"
        cancelLabel="Not yet"
        busy={busy}
        onConfirm={() => void closeAsFine()}
        onCancel={() => setClosingAsFine(false)}
      />

      <ConfirmDialog
        visible={canAct && confirming}
        question={`Send report for ${order.title}?`}
        body={`${issueKindLabel(kind)} · ${photos.length} ${photos.length === 1 ? "photo" : "photos"}\n\nThis pauses the supplier’s payout. Only one report can be open and you can’t withdraw it in the app. Expect an outcome within 2 business days.`}
        confirmLabel="Send report"
        cancelLabel="Keep checking"
        busy={busy}
        onConfirm={() => void submit()}
        onCancel={() => setConfirming(false)}
      />
    </View>
  );
}
