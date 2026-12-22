import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Keyboard, Text, View } from "react-native";

import { DropoffDetails } from "@/components/DropoffDetails";
import { DropoffLocator } from "@/components/DropoffLocator";
import { EmptyState } from "@/components/EmptyState";
import { ErrorScreenState } from "@/components/ErrorState";
import { FormScreen } from "@/components/FormScreen";
import { PrintSticker } from "@/components/PrintSticker";
import { PrimaryButton } from "@/components/PrimaryButton";
import { SkeletonBlock } from "@/components/Skeleton";
import { useDropoffEditor } from "@/hooks/useDropoffEditor";
import { editableAddress } from "@/lib/address";
import * as api from "@/lib/api";
import { SAVED_PLACES_READ_ERROR, userFacingError } from "@/lib/copy";
import { HOME_LABEL, WORK_LABEL } from "@/lib/savedPlaces";
import { isGeoPoint } from "@/lib/tracking";
import { useExpress } from "@/store/express";
import { useSession } from "@/store/session";

type Params = {
  preset?: string;
  addressId?: string;
  lat?: string;
  lng?: string;
  for?: string;
};

export default function SavedPlaceScreen() {
  const params = useLocalSearchParams<Params>();
  const owner = useSession((state) => state.user?.id);
  const key = [owner, params.addressId, params.preset, params.lat, params.lng, params.for].join("|");
  return <PlaceEditor key={key} {...params} owner={owner} />;
}

function PlaceEditor({ addressId, preset, lat, lng, for: forFlow, owner }: Params & { owner?: string }) {
  const router = useRouter();
  const spot = !addressId && lat && lng ? { lat: Number(lat), lng: Number(lng) } : null;
  const hasSpot = !!spot && isGeoPoint(spot);
  const presetLabel = preset === "home" ? HOME_LABEL : preset === "work" ? WORK_LABEL : "";
  const lockedLabel = addressId ? "" : presetLabel;
  const editor = useDropoffEditor({
    initialLabel: lockedLabel,
    skipPrePin: Boolean(addressId) || hasSpot,
  });
  const { loadSaved } = editor;
  const [original, setOriginal] = useState<api.ClientAddress | null>(null);
  const [missing, setMissing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const pending = useRef<symbol | null>(null);

  useEffect(() => {
    // Pressing a spot on the Express map pre-fills the pin once.
    if (spot && hasSpot) editor.pickPin(spot);
    return () => { pending.current = null; };
    // Route inputs are stable for the lifetime of this keyed editor.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!addressId) return;
    let cancelled = false;
    void api.listAddresses().then((addresses) => {
      if (cancelled) return;
      const address = addresses.find((row) => row.id === addressId);
      if (!address) {
        setMissing(true);
        return;
      }
      loadSaved({
        label: address.label,
        ...editableAddress(address.addressLine),
        point: { lat: address.point.lat, lng: address.point.lng },
      });
      setOriginal(address);
    }).catch((error) => {
      if (!cancelled) setLoadError(userFacingError(error, SAVED_PLACES_READ_ERROR));
    });
    return () => { cancelled = true; };
  }, [addressId, attempt, loadSaved]);

  // Never present a blank creation form while an existing address is loading.
  if (addressId && !original) {
    return (
      <FormScreen>
        {missing ? (
          <View className="gg-page pt-4">
            <EmptyState
              title="Address removed"
              illustration={<PrintSticker name="pin" size={52} />}
              body="This address is no longer in Saved Places."
              actionLabel="View saved places"
              onAction={() => router.dismissTo("/saved-places")}
            />
          </View>
        ) : loadError ? (
          <ErrorScreenState
            label="Couldn’t open address"
            body={loadError}
            onRetry={() => { setLoadError(null); setAttempt((n) => n + 1); }}
          />
        ) : (
          <View className="gg-page gap-3 pt-3" accessible accessibilityLabel="Loading address">
            <SkeletonBlock className="h-12 rounded-field" />
            <SkeletonBlock className="h-64 rounded-card" />
          </View>
        )}
      </FormScreen>
    );
  }

  const label = lockedLabel || editor.saveLabel;
  const previous = original ? editableAddress(original.addressLine) : null;
  const unchanged = !!original && !!previous && original.label === label &&
    previous.line1 === editor.line1.trim() && previous.landmark === editor.landmark.trim() &&
    original.point.lat === editor.point?.lat && original.point.lng === editor.point?.lng;
  const heading = original?.label || (lockedLabel ? `Add ${lockedLabel.toLowerCase()}` : "Add a place");
  // POST /me/addresses always creates a new row. A copy never removes or
  // replaces the existing default and never changes an open basket.
  const action = unchanged ? (forFlow === "express" ? "Use this address" : "Done")
    : original ? "Save a copy" : "Save this address";

  async function save() {
    if (pending.current || useSession.getState().user?.id !== owner) return;
    editor.setTouched(true);
    if (!editor.point || (!unchanged && !editor.ready)) return;
    const token = Symbol();
    pending.current = token;
    Keyboard.dismiss();
    setBusy(true);
    setSaveError(null);
    try {
      const saved = unchanged && original ? original : await api.saveAddress({
        label,
        addressLine: editor.addressLine,
        point: { ...editor.point, label: editor.addressLine },
        isDefault: false,
      });
      if (pending.current !== token || useSession.getState().user?.id !== owner) return;
      if (forFlow === "express") {
        useExpress.getState().setPlace({
          lat: saved.point.lat,
          lng: saved.point.lng,
          label: saved.addressLine || saved.label,
          addressId: saved.id,
        });
      }
      router.back();
    } catch (error) {
      if (pending.current !== token) return;
      pending.current = null;
      setSaveError(userFacingError(error, "Couldn’t save this address. Try again."));
      setBusy(false);
    }
  }

  const guidance = editor.touched && !editor.ready && !unchanged
    ? editor.outside ? "Move the pin inside Davao City."
    : editor.reversing || editor.locating ? "Checking your pin…"
    : editor.point ? "Enter the street and building."
    : "Search or tap the map to set a pin."
    : null;

  return (
    <FormScreen
      footer={
        <View className="gg-page gap-2 bg-canvas py-2">
          {saveError || guidance ? (
            <Text accessibilityRole="alert" accessibilityLiveRegion="polite" className="text-caption text-error">
              {saveError || guidance}
            </Text>
          ) : null}
          <PrimaryButton label={busy ? "Saving…" : action} onPress={() => void save()} disabled={busy} />
        </View>
      }
    >
      <View className="gg-page gap-4 pb-5 pt-2" pointerEvents={busy ? "none" : "auto"}>
        <View className="gap-1">
          <Text accessibilityRole="header" className="text-h2 text-text-primary">{heading}</Text>
          <Text className="text-body text-text-secondary">
            {original ? "Changes save as a copy." : "The map pin sets your delivery fee."}
          </Text>
        </View>
        <DropoffLocator editor={editor} />
        <DropoffDetails editor={editor} labelLocked={!!lockedLabel} namePlaceholder={lockedLabel || "Studio"} />
        {editor.notice ? <Text className="text-body text-text-secondary">{editor.notice}</Text> : null}
      </View>
    </FormScreen>
  );
}
