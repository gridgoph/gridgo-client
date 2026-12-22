import { ChevronDown, ChevronUp, Repeat2 } from "lucide-react-native";
import { useRef, useState } from "react";
import { Text, View } from "react-native";
import { Pressable } from "@/components/Pressable";

import { PrintSticker } from "@/components/PrintSticker";
import { TabSticker } from "@/components/TabSticker";
import { DeliveryMap } from "@/components/DeliveryMap";
import { PinDetailsFields, pinDetailsFrom, pinDetailsProblem, receiverFor, type PinDetails } from "@/components/deliveryPin/PinDetailsFields";
import { PinPaymentForm } from "@/components/deliveryPin/PinPaymentForm";
import { ErrorState } from "@/components/ErrorState";
import { PrimaryButton } from "@/components/PrimaryButton";
import { SecondaryButton } from "@/components/SecondaryButton";
import { SpecRow } from "@/components/SpecRow";
import { StatusChip, type StatusIconName, type StatusTone } from "@/components/StatusChip";
import { useThemeColors } from "@/hooks/useTheme";
import * as api from "@/lib/api";
import { formatPhp } from "@/lib/api";
import { userFacingError } from "@/lib/copy";
import {
  appliedChangeLine,
  changeAllowanceLine,
  deliveryPinView,
  feeDifferenceLine,
  pinZoneLabel,
  receiverLine,
  type DeliveryPinView,
} from "@/lib/deliveryPin";
import { formatTimelineStamp } from "@/lib/relativeTime";
import { isGeoPoint } from "@/lib/tracking";
import { usePlatformSettings } from "@/store/platformSettings";

type Props = {
  order: api.Order;
  /** Holds the screen's one yellow control when nothing above it does. */
  primary: boolean;
  /** The tracking screen already draws the map above this card. */
  showMap?: boolean;
  onChangePin: () => void;
  onUpdated: (pin: api.DeliveryPin) => void;
  onRefresh: () => void;
};

const CHIP: Record<Exclude<DeliveryPinView["kind"], "ask">, { tone: StatusTone; icon: StatusIconName; label: string }> = {
  pay: { tone: "warning", icon: "clock", label: "New pin not saved yet" },
  checking: { tone: "info", icon: "clock", label: "Payment being checked" },
  set: { tone: "success", icon: "circle-check", label: "You'll be there" },
};

/**
 * Where the rider is going, and whether the client will be there.
 *
 * Asked once production finishes (gridgo-api `docs/DELIVERY_PIN_API.md`). The
 * card always shows the pin in use — the address, its zone, the notes and who
 * receives it — and what the client may still do about it. A dearer change is
 * drawn as a proposal beside the pin in use, never as the pin, until
 * Operations confirms its payment.
 */
export function DeliveryPinCard(props: Props) {
  // A different order or a new server version must not inherit a receiver draft.
  return <PinCard key={JSON.stringify([props.order.id, props.order.deliveryPin?.version])} {...props} />;
}

function PinCard({ order, primary, showMap = true, onChangePin, onUpdated, onRefresh }: Props) {
  const view = deliveryPinView(order);
  const settings = usePlatformSettings((state) => state.settings);
  const [editing, setEditing] = useState(false);
  const [details, setDetails] = useState<PinDetails | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sending = useRef(false);
  const attempt = useRef<{ body: string; key: string } | null>(null);
  if (!view) return null;
  const { pin } = view;
  const readOnly = view.kind === "set" && view.readOnly;
  const current = details ?? pinDetailsFrom(pin);
  const confirmed = pin.status === "confirmed";
  const chip = view.kind === "set" && !confirmed
    ? { tone: "neutral" as const, icon: "clock" as const, label: "Not confirmed" }
    : view.kind === "set" && pin.receiverName.trim()
      ? { ...CHIP.set, label: "Receiver confirmed" }
      : view.kind === "ask" ? null : CHIP[view.kind];

  const confirm = async (withDetails: boolean) => {
    if (sending.current || readOnly || !pin.canConfirm) return;
    const problem = withDetails ? pinDetailsProblem(current) : null;
    if (problem) {
      setError(problem);
      return;
    }
    const input = withDetails
      ? { expectedVersion: pin.version, notes: current.notes.trim(), receiverName: receiverFor(current) }
      : { expectedVersion: pin.version };
    const body = JSON.stringify(input);
    if (attempt.current?.body !== body) attempt.current = { body, key: api.newIdempotencyKey() };
    sending.current = true;
    setBusy(true);
    setError(null);
    try {
      const saved = await api.confirmDeliveryPin(order.id, input, attempt.current.key);
      attempt.current = null;
      setEditing(false);
      setDetails(null);
      onUpdated(saved);
    } catch (caught) {
      setError(userFacingError(caught, "Your answer did not reach GRIDGO. Check your connection and try again."));
      if (caught instanceof api.ApiError && caught.status === 409) onRefresh();
    } finally {
      sending.current = false;
      setBusy(false);
    }
  };

  const heading = editing ? "Notes and receiver" :
    view.kind === "ask"
      ? "Will you be at this pin?"
      : view.kind === "pay"
        ? `Pay ${formatPhp(view.change.feeDifferenceMinor)} to save your new pin`
        : view.kind === "checking"
          ? "We are checking your pin payment"
          : "Your delivery pin";
  const intro = view.kind === "pay" || view.kind === "checking"
    ? "Your original pin stays in use until Operations confirms payment."
    : view.kind === "set" && confirmed && pin.confirmedAt
      ? `Confirmed ${formatTimelineStamp(pin.confirmedAt)}`
      : null;
  const editDetails = () => { setError(null); setEditing(true); };
  const cancelEdit = () => { setDetails(null); setError(null); setEditing(false); };

  const MainButton = primary ? PrimaryButton : SecondaryButton;
  const applied = appliedChangeLine(pin.change);

  return (
    <View className="gg-card gap-4" testID="delivery-pin-card">
      <View className="gap-2">
        {chip && !editing ? <StatusChip tone={chip.tone} icon={chip.icon} label={chip.label} /> : null}
        <Text accessibilityRole="header" className="text-h3 text-text-primary">{heading}</Text>
        {intro && !editing ? <Text className="text-caption text-text-secondary">{intro}</Text> : null}
      </View>

      <PinFacts
        pin={pin}
        zone={pinZoneLabel(pin.zone, settings)}
        title={view.kind === "pay" || view.kind === "checking" ? "Pin in use" : null}
        showMap={showMap && isGeoPoint(pin.point)}
        editing={editing}
      />

      {view.kind === "pay" || view.kind === "checking" ? (
        <View className="gg-panel gap-1">
          <Text className="text-caption text-text-muted">Your new pin</Text>
          <Text className="text-body-lg text-text-primary">{view.change.point.label}</Text>
          <Text className="text-caption text-text-muted">
            {[pinZoneLabel(view.change.zone, settings), feeDifferenceLine(view.change.feeDifferenceMinor)].filter(Boolean).join(" · ")}
          </Text>
          {view.kind === "checking" && view.change.payment ? (
            <View className="pt-2">
              <SpecRow label="Amount sent" value={formatPhp(view.change.feeDifferenceMinor)} />
              <SpecRow label="Reference you sent" value={view.change.payment.reference} />
            </View>
          ) : null}
        </View>
      ) : null}

      {(view.kind === "ask" || view.kind === "set") && view.lapsed ? (
        <Text className="text-body text-text-secondary">
          {pin.canChange
            ? "You kept this pin. The new pin you chose was not saved, and nothing was charged for it."
            : "A rider was already assigned. The pin above still applies. You weren’t charged for the change."}
        </Text>
      ) : null}

      {view.kind === "pay" ? (
        <PinPaymentForm
          orderId={order.id}
          pin={pin}
          change={view.change}
          primary={primary}
          onSaved={onUpdated}
          onConflict={onRefresh}
        />
      ) : null}

      {editing && !readOnly ? (
        <View pointerEvents={busy ? "none" : "auto"} className="gap-4">
          <PinDetailsFields value={current} onChange={(next) => { setError(null); setDetails(next); }} disabled={busy} />
        </View>
      ) : null}

      {error && !readOnly ? <ErrorState label="Not saved" body={error} /> : null}

      {readOnly ? null : view.kind === "ask" ? (
        <View className="gap-3">
          <MainButton
            label={busy ? "Sending…" : (editing ? current.someoneElse : !!pin.receiverName.trim()) ? "Confirm receiver" : "Yes, I'll be here"}
            disabled={busy}
            onPress={() => void confirm(editing)}
          />
          {editing ? (
            <QuietLink label="Cancel" onPress={cancelEdit} disabled={busy} />
          ) : (
            <>
              {pin.canChange ? <SecondaryButton label="Change pin" disabled={busy} onPress={onChangePin} /> : null}
              <QuietLink label="Notes and receiver" onPress={editDetails} disabled={busy} />
            </>
          )}
        </View>
      ) : view.kind === "set" && editing ? (
        <View className="gap-3">
          <SecondaryButton label={busy ? "Saving…" : "Save these details"} disabled={busy} onPress={() => void confirm(true)} />
          <QuietLink label="Cancel" onPress={cancelEdit} disabled={busy} />
        </View>
      ) : view.kind === "set" ? (
        <View className="gap-3">
          {pin.canChange ? <SecondaryButton label="Change pin" onPress={onChangePin} /> : null}
          {pin.canConfirm && confirmed ? (
            <QuietLink label="Edit notes or receiver" onPress={editDetails} disabled={busy} />
          ) : null}
        </View>
      ) : view.kind === "pay" ? (
        <SecondaryButton label="Choose a different pin" disabled={busy} onPress={onChangePin} />
      ) : null}

      {view.kind === "pay" && pin.canConfirm ? (
        <QuietLink label="Keep the pin in use instead" onPress={() => void confirm(false)} />
      ) : null}

      {!editing && !readOnly && (view.kind === "ask" || view.kind === "set") && (pin.canConfirm || pin.canChange || pin.changeUsed) ? (
        <AllowanceLine text={changeAllowanceLine(pin, view)} detail={applied} />
      ) : null}
    </View>
  );
}

/** The pin in use: address, zone, notes and receiver. */
function PinFacts({ pin, zone, title, showMap, editing }: {
  pin: api.DeliveryPin;
  zone: string | null;
  title: string | null;
  showMap: boolean;
  editing: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const colors = useThemeColors();
  const Chevron = expanded ? ChevronUp : ChevronDown;
  return (
    <View className="gap-2">
      <View className="flex-row items-start gap-3">
        <PrintSticker name="pin" size={28} />
        <View className="min-w-0 flex-1 gap-1">
          {title ? <Text className="text-caption text-text-secondary">{title}</Text> : null}
          <Text className="text-body font-medium text-text-primary">{pin.point.label}</Text>
          {zone ? <Text className="text-caption text-text-secondary">{zone}</Text> : null}
        </View>
      </View>
      {!editing ? (
        <View className="flex-row items-start gap-3">
          <TabSticker name="account" focused={false} size={28} />
          <View className="min-w-0 flex-1 gap-1">
            <Text className="text-body text-text-primary">{receiverLine(pin)}</Text>
            {pin.notes.trim() ? <Text className="text-caption text-text-secondary">{pin.notes}</Text> : null}
          </View>
        </View>
      ) : null}
      {showMap ? (
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded }}
          accessibilityLabel={expanded ? "Hide map" : "Show map"}
          className="gg-touch flex-row items-center justify-between gap-2"
          onPress={() => setExpanded((open) => !open)}
        >
          <Text className="min-w-0 flex-1 text-button text-text-primary">{expanded ? "Hide map" : "Show map"}</Text>
          <Chevron size={20} color={colors.textSecondary} aria-hidden />
        </Pressable>
      ) : null}
      {showMap && expanded ? (
        <View className="overflow-hidden rounded-card">
          <DeliveryMap pickup={null} dropoff={pin.point} rider={null} stale={false} route={[]} routed={false} />
        </View>
      ) : null}
    </View>
  );
}

/** The one change, and whether it is still there to use. */
function AllowanceLine({ text, detail }: { text: string; detail: string | null }) {
  const colors = useThemeColors();
  return (
    <View className="flex-row gap-3 border-t border-outline-subtle pt-3" accessible accessibilityRole="text">
      <Repeat2 size={18} color={colors.textMuted} strokeWidth={2} aria-hidden />
      <View className="min-w-0 flex-1 gap-0.5">
        <Text className="text-caption text-text-secondary">{text}</Text>
        {detail ? <Text className="text-caption text-text-muted">{detail}</Text> : null}
      </View>
    </View>
  );
}

function QuietLink({ label, onPress, disabled = false }: { label: string; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      accessibilityState={{ disabled }}
      className="gg-touch items-center justify-center"
      style={({ pressed }) => (pressed ? { opacity: 0.7 } : undefined)}
    >
      <Text className="text-center text-button text-text-primary">{label}</Text>
    </Pressable>
  );
}
