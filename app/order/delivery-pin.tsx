import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Keyboard, Text, View } from "react-native";

import { PinDetailsFields, pinDetailsFrom, pinDetailsProblem, receiverFor, type PinDetails } from "@/components/deliveryPin/PinDetailsFields";
import { PinReview } from "@/components/deliveryPin/PinReview";
import { DropoffDetails } from "@/components/DropoffDetails";
import { DropoffLocator } from "@/components/DropoffLocator";
import { EmptyState } from "@/components/EmptyState";
import { ErrorState } from "@/components/ErrorState";
import { FormScreen } from "@/components/FormScreen";
import { PrimaryButton } from "@/components/PrimaryButton";
import { PrintSticker } from "@/components/PrintSticker";
import { SecondaryButton } from "@/components/SecondaryButton";
import { SkeletonList } from "@/components/Skeleton";
import { useDeliveryPinPreview } from "@/hooks/useDeliveryPinPreview";
import { useDropoffEditor } from "@/hooks/useDropoffEditor";
import { editableAddress } from "@/lib/address";
import * as api from "@/lib/api";
import { isCashOrder } from "@/lib/cash";
import { userFacingError } from "@/lib/copy";
import { feeDifferenceLine, PIN_LABEL_MAX } from "@/lib/deliveryPin";
import { useSession } from "@/store/session";

const pointKey = (point: { lat: number; lng: number }) => `${point.lat.toFixed(6)},${point.lng.toFixed(6)}`;

/** The API allows one applied change, up to first dispatch (docs/DELIVERY_PIN_API.md). */
export default function DeliveryPinChangeScreen() {
  const { orderId } = useLocalSearchParams<{ orderId?: string }>();
  const owner = useSession((state) => state.user?.id);
  return <PinEditor key={JSON.stringify([owner, orderId])} orderId={orderId ?? ""} owner={owner} />;
}

function PinEditor({ orderId, owner }: { orderId: string; owner?: string }) {
  const router = useRouter();
  const [order, setOrder] = useState<api.Order | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [details, setDetails] = useState<PinDetails | null>(null);
  const [review, setReview] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const attempt = useRef<{ body: string; key: string } | null>(null);
  const request = useRef<symbol | null>(null);
  const saving = useRef(false);
  const original = useRef<api.DeliveryPin | null>(null);
  const editor = useDropoffEditor({ skipPrePin: true });
  const { loadSaved } = editor;

  const [read, setRead] = useState(0);
  useEffect(() => {
    if (!orderId) return;
    const token = Symbol();
    request.current = token;
    void api.getOrder(orderId).then((result) => {
      if (request.current !== token) return;
      const pin = result.deliveryPin;
      // A failed first read must still populate the form on retry. A reprice
      // preserves the chosen destination but never overwrites newer receiver details.
      if (pin && !original.current) {
        loadSaved({ label: "", ...editableAddress(pin.point.label), point: pin.point });
      }
      if (pin && original.current?.version !== pin.version) setDetails(null);
      original.current = pin ?? null;
      setOrder(result);
    }).catch((caught) => {
      if (request.current === token) setLoadError(userFacingError(caught, "Couldn’t open this order. Try again."));
    });
    return () => { request.current = null; };
  }, [orderId, loadSaved, read]);

  const reload = () => {
    setLoadError(null);
    setOrder(null);
    setRead((n) => n + 1);
  };

  const pin = order?.deliveryPin ?? null;
  const cash = !!order && isCashOrder(order);
  const allowed = !!pin?.canChange && !cash && !pin.changeUsed &&
    pin.change?.status !== "pending_confirmation" && order?.fulfillmentMode !== "pickup";
  const point = editor.point;
  const label = editor.addressLine;
  const moved = !!pin && !!point && pointKey(point) !== pointKey(pin.point);
  const destination = allowed && moved && editor.ready && label.length <= PIN_LABEL_MAX
    ? { lat: point.lat, lng: point.lng, label } : null;
  const { preview, failure, retry } = useDeliveryPinPreview(orderId, pin?.version ?? null, destination);

  const exit = () => {
    if (router.canGoBack()) router.back();
    else if (orderId) router.replace({ pathname: "/order/[id]", params: { id: orderId } });
    else router.replace("/(tabs)/orders");
  };

  if (!orderId || !order || !pin || !allowed) {
    const reason = !orderId || !pin || order?.fulfillmentMode === "pickup"
      ? "This order has no delivery pin to change."
      : cash ? "Pin changes aren’t available for cash orders."
      : pin.changeUsed ? "You’ve already used your one pin change."
      : pin.change?.status === "pending_confirmation" ? "Operations is checking your payment. The original pin is still in use."
      : "The delivery address is locked. Message GRIDGO if you need help.";
    return (
      <FormScreen>
        <View className="gg-page gap-4 pt-4">
          {loadError ? (
            <>
              <ErrorState label="Could not open" body={loadError} onRetry={reload} />
              <SecondaryButton label="Back to the order" onPress={exit} />
            </>
          ) : orderId && !order ? <SkeletonList count={2} /> : (
            <EmptyState
              title="Pin unavailable"
              illustration={<PrintSticker name="pin" size={48} />}
              body={reason}
              actionLabel={orderId ? "Back to the order" : "View orders"}
              onAction={exit}
            />
          )}
        </View>
      </FormScreen>
    );
  }

  const current = details ?? pinDetailsFrom(pin);
  const problem = pinDetailsProblem(current);
  const guidance = !moved ? "Tap the map or search for a new pin."
    : editor.outside ? "Move the pin inside Davao City."
    : editor.reversing || editor.locating ? "Checking your pin…"
    : !editor.addressCheck.ok ? "Add the street and building."
    : label.length > PIN_LABEL_MAX ? `Limit the address to ${PIN_LABEL_MAX} characters.`
    : problem ?? (preview ? feeDifferenceLine(preview.feeDifferenceMinor) : "Checking the delivery fee…");

  async function save() {
    if (!destination || !preview || !pin || problem || !review || saving.current ||
        !request.current || useSession.getState().user?.id !== owner) return;
    const token = request.current;
    const input = {
      expectedVersion: pin.version,
      point: destination,
      notes: current.notes.trim(),
      receiverName: receiverFor(current),
      feeDifferenceMinor: preview.feeDifferenceMinor,
      acknowledgeOneChange: true as const,
    };
    const body = JSON.stringify(input);
    if (attempt.current?.body !== body) attempt.current = { body, key: api.newIdempotencyKey() };
    saving.current = true;
    setBusy(true);
    setError(null);
    try {
      await api.changeDeliveryPin(orderId, input, attempt.current.key);
      if (request.current !== token) return;
      attempt.current = null;
      setReview(false);
      exit();
    } catch (caught) {
      if (request.current !== token) return;
      saving.current = false;
      setBusy(false);
      const message = userFacingError(caught, "Couldn’t save the pin. Try again.");
      if (caught instanceof api.ApiError && caught.status === 409) {
        // The price or permission may have changed even at the same pin.
        // Unmount the review to clear consent before asking for a fresh quote.
        setReview(false);
        attempt.current = null;
        setNotice(message);
        retry();
        reload();
      } else setError(message);
    }
  }

  return (
    <FormScreen
      overlay={review && preview && destination ? (
        <PinReview
          address={destination.label}
          notes={current.notes.trim()}
          receiver={receiverFor(current)}
          preview={preview}
          busy={busy}
          error={error}
          onSave={() => void save()}
          onClose={() => setReview(false)}
        />
      ) : null}
      footer={
        <View className="gg-page gap-2 bg-canvas py-2">
          <Text
            className={error || failure ? "text-caption text-error" : "text-caption text-text-secondary"}
            accessibilityLiveRegion="polite"
          >
            {error ?? failure?.error ?? guidance}
          </Text>
          {failure ? (
            <PrimaryButton
              label={failure.refreshOrder ? "Refresh order" : "Retry price"}
              onPress={() => { retry(); if (failure.refreshOrder) reload(); }}
            />
          ) : (
            <PrimaryButton
              label={busy ? "Saving…" : "Review pin"}
              disabled={!preview || !!problem || busy}
              busy={busy}
              onPress={() => { Keyboard.dismiss(); setError(null); setNotice(null); setReview(true); }}
            />
          )}
        </View>
      }
    >
      <View className="gg-page gap-4 pb-6 pt-2" pointerEvents={busy ? "none" : "auto"}>
        <View className="flex-row items-start gap-3">
          <PrintSticker name="pin" size={32} />
          <View className="min-w-0 flex-1 gap-1">
            <Text accessibilityRole="header" className="text-body-lg font-bold text-text-primary">One pin change</Text>
            <Text className="text-body text-text-secondary">Available until a rider is assigned.</Text>
            {pin.change?.status === "pending_payment" ? (
              <Text className="text-caption text-text-secondary">This replaces your unpaid pin request.</Text>
            ) : null}
          </View>
        </View>
        {notice ? <Text accessibilityRole="alert" className="text-body text-text-primary">{notice}</Text> : null}
        <DropoffLocator editor={editor} />
        {editor.notice ? <Text className="text-body text-text-secondary">{editor.notice}</Text> : null}
        {moved ? (
          <Text className="text-caption text-text-secondary">Current pin · {pin.point.label}</Text>
        ) : null}
        <DropoffDetails editor={editor} labelLocked />
        <PinDetailsFields value={current} onChange={setDetails} disabled={busy} />
      </View>
    </FormScreen>
  );
}
