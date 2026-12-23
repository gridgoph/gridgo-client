import { useCallback, useRef, useState } from "react";
import { Text, type TextInput, View } from "react-native";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";

import { FormScreen } from "@/components/FormScreen";
import { FormField } from "@/components/form/FormField";
import { TextField } from "@/components/form/TextField";
import { OrderDocumentState } from "@/components/OrderDocumentState";
import { PrintSticker } from "@/components/PrintSticker";
import { SkeletonLine, SkeletonList } from "@/components/Skeleton";
import { PrimaryButton } from "@/components/PrimaryButton";
import { SpecRow } from "@/components/SpecRow";
import * as api from "@/lib/api";
import { userFacingError } from "@/lib/copy";
import {
  EMPTY_PHYSICAL_INVOICE,
  PHYSICAL_INVOICE_ADDRESS_MAX,
  PHYSICAL_INVOICE_BLURB,
  PHYSICAL_INVOICE_CONTACT_MAX,
  PHYSICAL_INVOICE_HOURS_MAX,
  firstPhysicalInvoiceError,
  physicalInvoiceFieldError,
  physicalInvoiceRequestsEnabled,
  trimPhysicalInvoice,
  type PhysicalInvoiceDraft,
  type PhysicalInvoiceField,
  type PhysicalInvoiceRequest,
} from "@/lib/physicalInvoice";
import { formatTimelineStamp } from "@/lib/relativeTime";
import { useSession } from "@/store/session";
import { usePlatformSettings } from "@/store/platformSettings";

/**
 * Ask GRIDGO for a printed invoice at an office.
 *
 * For when the rider is not there to hand one over at the door. The request
 * is the contact, the office address, and when someone is in — GRIDGO uses
 * those to send the copy later.
 *
 * While `physicalInvoiceRequestsEnabled` is off, nothing links here to file
 * one. A request already on file still shows; anything else that lands here (a
 * deep link, old history) is told the feature is paused rather than handed a
 * form GRIDGO is not taking.
 */
export default function PhysicalInvoiceScreen() {
  const { orderId } = useLocalSearchParams<{ orderId?: string }>();
  const owner = useSession((state) => state.user?.id);
  if (!orderId) {
    return <OrderDocumentState title="Incomplete invoice link" body="Open the order to find its invoice." />;
  }
  return <Invoice key={JSON.stringify([owner, orderId])} owner={owner} orderId={orderId} />;
}

type Read =
  | { kind: "loading" | "open" | "paused" }
  | { kind: "error"; message: string; inaccessible?: boolean }
  | { kind: "filed"; request: PhysicalInvoiceRequest };

function Invoice({ orderId, owner }: { orderId: string; owner?: string }) {
  const router = useRouter();
  const loadSettings = usePlatformSettings((state) => state.load);
  const [read, setRead] = useState<Read>({ kind: "loading" });
  const [draft, setDraft] = useState<PhysicalInvoiceDraft>(EMPTY_PHYSICAL_INVOICE);
  const [attempted, setAttempted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sequence = useRef(0);
  const sending = useRef(false);
  const contact = useRef<TextInput>(null);
  const address = useRef<TextInput>(null);
  const hours = useRef<TextInput>(null);

  const load = useCallback(async () => {
    const at = ++sequence.current;
    setRead({ kind: "loading" });
    setError(null);
    try {
      // A filed request stays readable even when settings are unavailable.
      const [request, settings] = await Promise.all([
        api.getPhysicalInvoice(orderId),
        loadSettings({ refresh: true }).catch(() => null),
      ]);
      if (at !== sequence.current) return;
      if (request) setRead({ kind: "filed", request });
      else if (!settings) setRead({ kind: "error", message: "Check your connection and try again." });
      else setRead({ kind: physicalInvoiceRequestsEnabled(settings) ? "open" : "paused" });
    } catch (caught) {
      if (at !== sequence.current) return;
      setRead({
        kind: "error",
        message: userFacingError(caught, "Check your connection and try again."),
        inaccessible: caught instanceof api.ApiError && (caught.status === 403 || caught.status === 404),
      });
    }
  }, [orderId, loadSettings]);

  useFocusEffect(
    useCallback(() => {
      void load();
      return () => { sequence.current++; };
    }, [load]),
  );

  const setField = (field: PhysicalInvoiceField, value: string) => {
    setError(null);
    setDraft((current) => ({ ...current, [field]: value }));
  };
  const fieldError = (field: PhysicalInvoiceField) =>
    attempted ? physicalInvoiceFieldError(field, draft[field]) : null;

  const send = async () => {
    if (read.kind !== "open" || sending.current || useSession.getState().user?.id !== owner) return;
    if (!physicalInvoiceRequestsEnabled(usePlatformSettings.getState().settings)) {
      await load();
      return;
    }
    setAttempted(true);
    const missing = firstPhysicalInvoiceError(draft);
    if (missing) {
      const inputs = { contactPerson: contact, officeAddress: address, operatingHours: hours };
      inputs[missing.field].current?.focus();
      return;
    }
    const at = ++sequence.current;
    sending.current = true;
    setBusy(true);
    setError(null);
    try {
      const request = await api.requestPhysicalInvoice(orderId, trimPhysicalInvoice(draft));
      if (sequence.current === at) setRead({ kind: "filed", request });
    } catch (caught) {
      if (sequence.current !== at) return;
      const code = caught instanceof api.ApiError ? caught.message : null;
      if (code === "physical_invoice_already_requested" || code === "physical_invoice_requests_disabled") {
        await load();
      } else {
        setError(userFacingError(caught, "Couldn’t confirm your request. Check your connection and try again."));
      }
    } finally {
      sending.current = false;
      setBusy(false);
    }
  };

  if (read.kind === "loading") {
    return (
      <FormScreen>
        <View className="gg-page gap-4 pt-4">
          <SkeletonLine width="w-3/5" height="h-7" />
          <SkeletonList count={3} />
        </View>
      </FormScreen>
    );
  }
  if (read.kind === "error") {
    return (
      <OrderDocumentState
        orderId={read.inaccessible ? undefined : orderId}
        title={read.inaccessible ? "Invoice unavailable" : "Invoice didn’t load"}
        body={read.message}
        onRetry={read.inaccessible ? undefined : () => void load()}
      />
    );
  }
  if (read.kind === "paused") {
    return (
      <OrderDocumentState
        orderId={orderId}
        title="Printed invoices unavailable"
        body="You can still view your order receipt in the app."
        showReceipt
      />
    );
  }
  if (read.kind === "filed") {
    const existing = read.request;
    return (
      <FormScreen>
        <View className="gg-page gap-5 pb-8 pt-4">
          <View className="items-center gap-3">
            <PrintSticker name="receipt" size={56} />
            <Text className="text-center text-h2 text-text-primary" accessibilityRole="header" accessibilityLiveRegion="polite">
              Physical invoice requested
            </Text>
          </View>
          <View className="gg-card">
            <SpecRow
              label="Promised delivery"
              value={existing.promisedDeliveryAt ? formatTimelineStamp(existing.promisedDeliveryAt) : "Waiting for a date"}
              whole
            />
            <SpecRow label="Contact person" value={existing.contactPerson} whole />
            <SpecRow label="Office address" value={existing.officeAddress} whole />
            <SpecRow label="Operating hours" value={existing.operatingHours} whole />
            <SpecRow label="Requested" value={formatTimelineStamp(existing.requestedAt)} whole />
          </View>
          <PrimaryButton
            label="View this order"
            onPress={() => router.dismissTo({ pathname: "/order/[id]", params: { id: orderId } })}
          />
        </View>
      </FormScreen>
    );
  }

  return (
    <FormScreen
      footer={
        <View className="gg-page gap-2 py-3">
          {error ? <Text accessibilityRole="alert" className="text-body text-error">{error}</Text> : null}
          <PrimaryButton label={busy ? "Sending…" : "Send request"} onPress={() => void send()} disabled={busy} />
        </View>
      }
    >
      <View className="gg-page gap-5 pb-6 pt-4">
        <View className="gap-2">
          <Text accessibilityRole="header" className="text-h2 text-text-primary">Request a physical invoice</Text>
          <Text className="text-body text-text-secondary">{PHYSICAL_INVOICE_BLURB}</Text>
        </View>

        <FormField label="Contact person" error={fieldError("contactPerson")}>
          <TextField
            inputRef={contact}
            value={draft.contactPerson}
            onChangeText={(value) => setField("contactPerson", value)}
            accessibilityLabel="Contact person"
            autoCapitalize="words"
            returnKeyType="next"
            onSubmitEditing={() => address.current?.focus()}
            editable={!busy}
            invalid={!!fieldError("contactPerson")}
            maxLength={PHYSICAL_INVOICE_CONTACT_MAX}
            placeholder="Ana Reyes"
          />
        </FormField>
        <FormField label="Office address" error={fieldError("officeAddress")} helper="Street and building in Davao City.">
          <TextField
            inputRef={address}
            value={draft.officeAddress}
            onChangeText={(value) => setField("officeAddress", value)}
            accessibilityLabel="Office address"
            autoCapitalize="words"
            multiline
            editable={!busy}
            invalid={!!fieldError("officeAddress")}
            maxLength={PHYSICAL_INVOICE_ADDRESS_MAX}
            placeholder="7th floor, 12 J.P. Laurel Ave"
          />
        </FormField>
        <FormField label="Operating hours" error={fieldError("operatingHours")}>
          <TextField
            inputRef={hours}
            value={draft.operatingHours}
            onChangeText={(value) => setField("operatingHours", value)}
            accessibilityLabel="Operating hours"
            returnKeyType="done"
            editable={!busy}
            invalid={!!fieldError("operatingHours")}
            maxLength={PHYSICAL_INVOICE_HOURS_MAX}
            placeholder="Mon–Fri 9am–5pm"
          />
        </FormField>
      </View>
    </FormScreen>
  );
}
