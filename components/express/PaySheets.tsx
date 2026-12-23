import { useRouter } from "expo-router";
import { Banknote, Check, Clock, LocateFixed, Plus, QrCode } from "lucide-react-native";
import { useEffect, useRef, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";

import { PrintSticker } from "@/components/PrintSticker";
import { SecondaryButton } from "@/components/SecondaryButton";
import { ChoiceChips } from "@/components/express/ExpressChrome";
import { FormField } from "@/components/form/FormField";
import { TextField } from "@/components/form/TextField";
import { PaymentProofRow } from "@/components/PaymentProofRow";
import { ErrorState } from "@/components/ErrorState";
import { Sheet } from "@/components/Sheet";
import { useThemeColors } from "@/hooks/useTheme";
import * as api from "@/lib/api";
import { placeListLocationNote, requestCurrentLocation } from "@/lib/deviceLocation";
import { MY_LOCATION_LABEL } from "@/lib/expressPlace";
import { distanceLabel, readyLine, SORT_OPTIONS, sortExpressShops } from "@/lib/express";
import { homeDistanceLine, isHomePrinter, printerName } from "@/lib/homePrinter";
import { SAVED_PLACES_READ_ERROR, userFacingError } from "@/lib/copy";
import { checkPaymentReference } from "@/lib/payment";
import type { usePaymentProof } from "@/hooks/usePaymentProof";
import { expressFlow, useExpress } from "@/store/express";
import { useExpressPayment } from "@/store/checkoutPayment";

/** Rating, distance, queue and ready time on one line. */
export function shopFacts(shop: api.ExpressShop): string {
  return [
    shop.rating ? `★ ${shop.rating.average.toFixed(1)}` : null,
    isHomePrinter(shop) ? homeDistanceLine(shop.distanceMeters) : distanceLabel(shop.distanceMeters),
    shop.jobsAhead ? `${shop.jobsAhead} ahead` : "No queue",
    readyLine(shop.readyAt),
  ]
    .filter(Boolean)
    .join(" · ");
}

function Tag({ label, tone }: { label: string; tone: "info" | "warning" }) {
  return (
    <View className={tone === "info" ? "rounded-pill border border-info px-2" : "rounded-pill border border-warning px-2"}>
      <Text className={tone === "info" ? "text-caption font-medium text-info" : "text-caption font-medium text-warning"}>{label}</Text>
    </View>
  );
}

export function ShopTags({ shop }: { shop: api.ExpressShop }) {
  if (!shop.isNew && !shop.busy) return null;
  return (
    <View className="flex-row flex-wrap gap-1">
      {shop.isNew ? <Tag label="New" tone="info" /> : null}
      {shop.busy ? <Tag label="Busy" tone="warning" /> : null}
    </View>
  );
}

/** Preserve every ready time and printer name, including at large type. */
export function ExpressShopChoice({
  shop, selected, disabled = false, onPress,
}: {
  shop: api.ExpressShop;
  selected: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  const colors = useThemeColors();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="radio"
      accessibilityState={{ selected, checked: selected, disabled }}
      accessibilityLabel={`${printerName(shop)}${shop.isNew ? ", new" : ""}${shop.busy ? ", busy" : ""}. ${shopFacts(shop)}`}
      className={selected
        ? "min-h-14 gap-1 rounded-card border-2 border-accent bg-surface-high p-3"
        : "min-h-14 gap-1 rounded-card border border-outline bg-surface p-3"}
    >
      <View className="flex-row items-center gap-2">
        <PrintSticker name="pin" size={26} />
        <Text className="min-w-0 flex-1 text-body font-bold text-text-primary">{printerName(shop)}</Text>
        <View
          aria-hidden
          className={selected
            ? "h-6 w-6 items-center justify-center rounded-pill bg-accent"
            : "h-6 w-6 rounded-pill border-2 border-outline"}
        >
          {selected ? <Check size={16} color={colors.accentOn} strokeWidth={3} aria-hidden /> : null}
        </View>
      </View>
      <ShopTags shop={shop} />
      <Text className="text-caption text-text-secondary">{shopFacts(shop)}</Text>
    </Pressable>
  );
}

/** Open Express shops near the client, sorted three ways. Same price at every one. */
export function ShopSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const shops = useExpress((state) => state.shops);
  const shopsError = useExpress((state) => state.shopsError);
  const sort = useExpress((state) => state.sort);
  const supplierId = useExpress((state) => state.supplierId);
  const rows = sortExpressShops(shops ?? [], sort);
  return (
    <Sheet open={open} onClose={onClose} title="Choose a shop" subtitle="Same price at every shop" maxHeightRatio={0.8}>
      <ScrollView
        style={{ flexShrink: 1 }}
        contentContainerStyle={{ paddingHorizontal: 16, paddingVertical: 12, gap: 12 }}
      >
        <ChoiceChips label="Sort shops" options={SORT_OPTIONS} value={sort} onChange={(next) => useExpress.getState().setSort(next)} />
        {shopsError ? <Text className="text-caption text-error">{shopsError}</Text> : null}
        {shops && !rows.length ? (
          <Text className="py-6 text-center text-body text-text-secondary">No Express shop is open near you right now.</Text>
        ) : null}
        <View className="gap-2">
          {rows.map((shop) => (
            <ExpressShopChoice
              key={shop.supplierId}
              shop={shop}
              selected={shop.supplierId === supplierId}
              onPress={() => {
                useExpress.getState().chooseShop(shop.supplierId);
                onClose();
              }}
            />
          ))}
        </View>
      </ScrollView>
    </Sheet>
  );
}

/**
 * Where the client is. Shops are measured from here, and a delivery goes
 * here. A delivery needs a saved place (a rider needs the words); picking up
 * may use the phone's location, asked for only on this tap.
 */
export function PlaceSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const router = useRouter();
  const colors = useThemeColors();
  const fulfilment = useExpress((state) => state.fulfilment);
  const place = useExpress((state) => state.place);
  const [addresses, setAddresses] = useState<api.ClientAddress[] | null>(null);
  // A failed read says so: an empty list would read as "no saved places".
  const [addressError, setAddressError] = useState<string | null>(null);
  const [addressRead, setAddressRead] = useState(0);
  const [locating, setLocating] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  // Each "Use my location" tap; a newer choice, closing the sheet or leaving drops a late answer.
  const tap = useRef(0);
  useEffect(() => {
    if (!open) tap.current++;
  }, [open]);
  useEffect(
    () => () => {
      tap.current++;
    },
    [],
  );

  useEffect(() => {
    if (!open) return;
    let alive = true;
    api
      .listAddresses()
      .then((rows) => {
        if (!alive) return;
        setAddresses(rows);
        setAddressError(null);
      })
      .catch((caught: unknown) => alive && setAddressError(userFacingError(caught, SAVED_PLACES_READ_ERROR)));
    return () => {
      alive = false;
    };
  }, [open, addressRead]);

  const locateMe = async () => {
    const mine = ++tap.current;
    const flow = expressFlow();
    // Only a newer client choice outranks this tap; a default landing meanwhile does not (lib/expressPlace.ts).
    const choice = useExpress.getState().placeChoice;
    setLocating(true);
    setNote(null);
    const result = await requestCurrentLocation();
    setLocating(false);
    // The client chose another place, closed the sheet or left Express while the phone answered.
    if (mine !== tap.current || expressFlow() !== flow || useExpress.getState().placeChoice !== choice) return;
    if (result.status !== "ok") {
      setNote(placeListLocationNote(result));
      return;
    }
    useExpress.getState().setPlace({ lat: result.point.lat, lng: result.point.lng, label: MY_LOCATION_LABEL, addressId: null, measured: true });
    onClose();
  };

  return (
    <Sheet open={open} onClose={onClose} title={fulfilment === "delivery" ? "Deliver to" : "Find shops near"}>
      {/* Many saved places scroll inside the sheet rather than running off its foot. */}
      <ScrollView testID="place-sheet-list" style={{ flexShrink: 1 }} contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 8, paddingTop: 12, gap: 8 }}>
        {fulfilment === "pickup" ? (
          <Pressable
            onPress={() => void locateMe()}
            disabled={locating}
            accessibilityRole="button"
            className="min-h-12 flex-row items-center gap-3 rounded-card border border-outline bg-surface px-3"
          >
            <LocateFixed size={20} color={colors.textPrimary} strokeWidth={2} aria-hidden />
            <Text className="min-w-0 flex-1 text-body font-medium text-text-primary">{locating ? "Finding you…" : "Use my location"}</Text>
            {place && !place.addressId ? <Check size={18} color={colors.textPrimary} strokeWidth={2.5} aria-hidden /> : null}
          </Pressable>
        ) : null}
        {note ? <Text className="text-caption text-error">{note}</Text> : null}
        {addressError ? (
          <ErrorState
            label="Saved places"
            body={addressError}
            onRetry={() => {
              setAddressError(null);
              setAddressRead((count) => count + 1);
            }}
          />
        ) : null}
        {(addresses ?? []).map((address) => {
          const chosen = place?.addressId === address.id;
          return (
            <Pressable
              key={address.id}
              onPress={() => {
                tap.current++;
                useExpress.getState().setPlace({
                  lat: address.point.lat,
                  lng: address.point.lng,
                  label: address.addressLine || address.label,
                  addressId: address.id,
                });
                onClose();
              }}
              accessibilityRole="radio"
              accessibilityState={{ selected: chosen }}
              className="min-h-12 flex-row items-center gap-3 rounded-card border border-outline bg-surface px-3 py-2"
            >
              <PrintSticker name="pin" size={28} />
              <View className="min-w-0 flex-1">
                <Text className="text-body font-medium text-text-primary">{address.label}</Text>
                {address.addressLine.trim() !== address.label.trim() ? (
                  <Text className="text-caption text-text-secondary">{address.addressLine}</Text>
                ) : null}
              </View>
              {chosen ? <Check size={18} color={colors.textPrimary} strokeWidth={2.5} aria-hidden /> : null}
            </Pressable>
          );
        })}
        <Pressable
          onPress={() => {
            onClose();
            router.push("/saved-place");
          }}
          accessibilityRole="button"
          className="min-h-12 flex-row items-center gap-3 px-3"
        >
          <Plus size={20} color={colors.textPrimary} strokeWidth={2} aria-hidden />
          <Text className="text-body font-medium text-text-primary">Add a place</Text>
        </Pressable>
      </ScrollView>
    </Sheet>
  );
}

/**
 * Today's payment options: GRIDGO's QR with the receipt screenshot and its
 * reference, or cash on delivery where GRIDGO allows it. Nothing reads as paid
 * here — Operations confirms the transfer.
 */
export function PayWithSheet({
  open,
  onClose,
  onShowQr,
  proof,
  cash,
  amountMinor,
}: {
  open: boolean;
  onClose: () => void;
  onShowQr: () => void;
  proof: ReturnType<typeof usePaymentProof>;
  cash: { eligible: boolean; reason: string | null };
  amountMinor: number | null;
}) {
  const colors = useThemeColors();
  // A shop or price change can withdraw cash while the payment draft survives.
  const method = useExpressPayment((state) => cash.eligible ? state.method : "qr_manual");
  const reference = useExpressPayment((state) => state.reference);
  const [touched, setTouched] = useState(false);
  const check = checkPaymentReference(reference);
  const reading = proof.ocr.status === "reading";

  return (
    <Sheet open={open} onClose={onClose} title="Pay with" subtitle={amountMinor != null ? `${api.formatPhp(amountMinor)} to GRIDGO` : undefined} maxHeightRatio={0.9}>
      <ScrollView
        testID="express-payment-fields"
        style={{ flexShrink: 1 }}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingHorizontal: 16, paddingVertical: 12, gap: 12 }}
      >
        {cash.eligible && (
          <ChoiceChips
            label="Payment method"
            options={[
              { value: "qr_manual", label: "QR Ph" },
              { value: "cash", label: "Cash on delivery" },
            ]}
            value={method}
            onChange={(next) => useExpressPayment.getState().chooseMethod(next)}
          />
        )}
        {method === "cash" ? (
          <View className="flex-row items-center gap-3 rounded-card border border-outline bg-surface p-3">
            <Banknote size={20} color={colors.textPrimary} strokeWidth={2} aria-hidden />
            <Text className="min-w-0 flex-1 text-body text-text-secondary">Pay the rider when it arrives.</Text>
          </View>
        ) : (
          <>
            <Pressable
              onPress={onShowQr}
              accessibilityRole="button"
              className="min-h-12 flex-row items-center gap-3 rounded-card border border-outline bg-surface px-3"
            >
              <QrCode size={20} color={colors.textPrimary} strokeWidth={2} aria-hidden />
              <Text className="min-w-0 flex-1 text-body font-medium text-text-primary">Show QR Ph code</Text>
            </Pressable>
            <PaymentProofRow
              compact
              primaryUpload
              state={proof.state}
              reading={reading}
              error={null}
              onPick={() => void proof.pick()}
              onReset={proof.reset}
              onRetry={() => void proof.retry()}
            />
            <FormField
              label="Payment reference"
              error={!reading && touched && !check.ok ? check.reason : null}
              helper={reading ? "Reading the receipt…" : "On the receipt from your wallet app"}
            >
              <TextField
                value={reference}
                onChangeText={(next) => useExpressPayment.getState().setReference(next)}
                onBlur={() => setTouched(true)}
                placeholder="e.g. 1234567890123"
                accessibilityLabel="Payment reference"
                autoCapitalize="characters"
                autoCorrect={false}
                maxLength={100}
                editable={!reading}
              />
            </FormField>
          </>
        )}
        {!cash.eligible && cash.reason ? (
          <View className="flex-row items-center gap-2">
            <Clock size={14} color={colors.textMuted} strokeWidth={2} aria-hidden />
            <Text className="min-w-0 flex-1 text-caption text-text-muted">{cash.reason}</Text>
          </View>
        ) : null}
        <SecondaryButton label="Done" onPress={onClose} />
      </ScrollView>
    </Sheet>
  );
}

