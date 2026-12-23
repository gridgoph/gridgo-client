import { useFocusEffect, useRouter } from "expo-router";
import { Check, ChevronDown, ChevronUp, LocateFixed, Plus } from "lucide-react-native";
import { useCallback, useEffect, useRef, useState } from "react";
import { Text, View, type TextInput } from "react-native";
import { Pressable } from "@/components/Pressable";
import { PrimaryButton } from "@/components/PrimaryButton";
import { PrintSticker } from "@/components/PrintSticker";
import { QuickActionIcon } from "@/components/QuickActionIcon";

import { ErrorState } from "@/components/ErrorState";
import { ChoiceChips } from "@/components/express/ExpressChrome";
import { FormField } from "@/components/form/FormField";
import { TextField } from "@/components/form/TextField";
import { FormScreen } from "@/components/FormScreen";
import { useThemeColors } from "@/hooks/useTheme";
import * as api from "@/lib/api";
import { SAVED_PLACES_READ_ERROR, userFacingError } from "@/lib/copy";
import { placeListLocationNote, requestCurrentLocation } from "@/lib/deviceLocation";
import { defaultPlaceDeps, MY_LOCATION_LABEL, resolveDefaultPlace, savedPlaceFrom } from "@/lib/expressPlace";
import { DEFAULT_GROUP_TIME_LIMIT, GROUP_TIME_LIMITS, type GroupTimeLimit } from "@/lib/expressGroup";
import { useExpressGroup } from "@/store/expressGroup";

type Mode = api.FulfilmentMode;
type Place = { lat: number; lng: number; label: string; addressId: string | null };

/** A backup phone the API will take: digits, spaces, brackets, dashes, an optional +. */
function phoneOk(phone: string): boolean {
  return /^\+?[0-9 ()-]{7,24}$/.test(phone.trim());
}

/**
 * Start a group order (gridgo-client#450): how it reaches the group, where,
 * who else may receive it, and how long people have to add files. Nothing is
 * priced or charged here; the shop is chosen at checkout.
 */
export default function NewGroupScreen() {
  const router = useRouter();
  const colors = useThemeColors();
  const busy = useExpressGroup((state) => state.busy === "create");
  const error = useExpressGroup((state) => state.error);
  const [mode, setMode] = useState<Mode | null>(null);
  const [chosenPlaces, setChosenPlaces] = useState<Partial<Record<Mode, Place>>>({});
  const [backupOpen, setBackupOpen] = useState(false);
  const backupNameRef = useRef<TextInput>(null);
  const backupPhoneRef = useRef<TextInput>(null);
  const scrollRef = useRef<{ scrollTo?: (opts: { y: number; animated?: boolean }) => void }>(null);
  const backupTop = useRef(0);
  const revealBackup = useRef(false);
  const [addresses, setAddresses] = useState<api.ClientAddress[] | null>(null);
  // A failed read says so: an empty list would read as "no saved places".
  const [addressError, setAddressError] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);
  const [locateNote, setLocateNote] = useState<string | null>(null);
  const [limit, setLimit] = useState<GroupTimeLimit>(DEFAULT_GROUP_TIME_LIMIT);
  const [backupName, setBackupName] = useState("");
  const [backupPhone, setBackupPhone] = useState("");
  const [attempted, setAttempted] = useState(false);

  // Two sources, in the order lib/expressPlace.ts sets for Express: a place
  // the client picked (by hand or "Use my location") wins; otherwise a
  // delivery goes to the saved place, and a pick-up starts from the phone's
  // measured position, else the saved place (asked for once, the first time
  // Pick up is chosen while this screen is in front). A late answer only
  // fills its own slot, so it can never replace a choice.
  const [pickupDefault, setPickupDefault] = useState<Place | null>(null);
  const askedHere = useRef(false);
  const live = useRef<{ mounted: boolean; focused: boolean; mode: Mode | null; picked: boolean; tap: number }>({
    mounted: true,
    focused: true,
    mode: null,
    picked: false,
    tap: 0,
  });
  useEffect(() => {
    const now = live.current;
    now.mounted = true;
    return () => {
      now.mounted = false;
      now.tap++;
    };
  }, []);
  const chosen = mode && chosenPlaces[mode];
  // Refresh a saved selection by id. A removed address must never be sent silently.
  const candidate = chosen ?? (mode === "delivery" ? savedPlaceFrom(addresses ?? []) : mode === "pickup" ? pickupDefault : null);
  const saved = candidate?.addressId ? addresses?.find((address) => address.id === candidate.addressId) : null;
  const place = !candidate?.addressId || !addresses ? candidate : saved
    ? { lat: saved.point.lat, lng: saved.point.lng, addressId: saved.id, label: saved.addressLine || saved.label }
    : null;

  /** The pick-up default, asked for only while this screen is in front and still wants it. */
  const askPickupDefault = useCallback(() => {
    const now = live.current;
    if (now.mode !== "pickup" || now.picked || askedHere.current || !now.focused) return;
    askedHere.current = true;
    setLocating(true);
    const stillWanted = () => now.mounted && now.focused && now.mode === "pickup" && !now.picked;
    void resolveDefaultPlace(true, defaultPlaceDeps(() => api.listAddresses()), stillWanted).then((found) => {
      if (!now.mounted) return;
      setLocating(false);
      if (found.kind === "undecided") {
        // Covered or left pick-up before the dialog: ask again when it is back.
        askedHere.current = false;
      } else if (found.kind === "none") {
        if (stillWanted()) setLocateNote(found.note);
      } else {
        setPickupDefault(found.place);
      }
    });
  }, []);

  const addressRead = useRef(0);
  const readAddresses = useCallback((alive: () => boolean) => {
    const mine = ++addressRead.current;
    api
      .listAddresses()
      .then((rows) => {
        if (!alive() || mine !== addressRead.current) return;
        setAddresses(rows);
        setAddressError(null);
      })
      .catch((caught: unknown) => alive() && mine === addressRead.current && setAddressError(userFacingError(caught, SAVED_PLACES_READ_ERROR)));
  }, []);

  // Saved places are read on focus, so one added from here is offered on return.
  // Coming back (from Add a place) also resumes a pick-up default not yet asked for.
  useFocusEffect(
    useCallback(() => {
      useExpressGroup.getState().clearError();
      live.current.focused = true;
      askPickupDefault();
      let alive = true;
      readAddresses(() => alive);
      const now = live.current;
      return () => {
        alive = false;
        now.focused = false;
      };
    }, [askPickupDefault, readAddresses]),
  );

  /** A place picked by hand: any "Use my location" still out is dropped. */
  const pickPlace = (next: Place) => {
    live.current.tap++;
    live.current.picked = true;
    const target = live.current.mode;
    if (target) setChosenPlaces((current) => ({ ...current, [target]: next }));
    setLocateNote(null);
  };

  const chooseMode = (next: Mode) => {
    setMode(next);
    live.current.mode = next;
    live.current.picked = Boolean(chosenPlaces[next]);
    setLocateNote(null);
    // A location tap was for the mode it was made in.
    live.current.tap++;
    askPickupDefault();
  };

  const delivery = mode === "delivery";
  const wantsBackup = delivery && (backupName.trim() !== "" || backupPhone.trim() !== "");
  const backupOk = !wantsBackup || (backupName.trim() !== "" && phoneOk(backupPhone));
  const placeOk = place != null && (!delivery || place.addressId != null);
  const blocker = !mode
    ? "Choose pick up or delivery."
    : !placeOk
      ? delivery
        ? "Choose a saved place to deliver to."
        : "Choose where you are, so shops are found near you."
      : !backupOk
        ? "Complete or remove the backup receiver."
        : null;

  const locateMe = async () => {
    const mine = ++live.current.tap;
    setLocating(true);
    setLocateNote(null);
    const result = await requestCurrentLocation();
    if (!live.current.mounted) return;
    setLocating(false);
    // Another place was picked or the mode changed while the phone answered.
    if (mine !== live.current.tap) return;
    if (result.status !== "ok") {
      setLocateNote(placeListLocationNote(result));
      return;
    }
    pickPlace({ lat: result.point.lat, lng: result.point.lng, label: MY_LOCATION_LABEL, addressId: null });
  };

  const focusBackup = () => {
    requestAnimationFrame(() => {
      if (!live.current.mounted || !live.current.focused || live.current.mode !== "delivery") return;
      scrollRef.current?.scrollTo?.({ y: Math.max(0, backupTop.current - 12), animated: false });
      (backupName.trim() ? backupPhoneRef : backupNameRef).current?.focus();
    });
  };

  const start = async () => {
    setAttempted(true);
    if (!backupOk && placeOk) {
      if (backupOpen) focusBackup();
      else {
        // Wait for the expanded layout. A scroll against the shorter content
        // stops before the error when a keyboard isn't already on screen.
        revealBackup.current = true;
        setBackupOpen(true);
      }
    }
    if (busy || blocker || !mode || !place) return;
    const group = await useExpressGroup.getState().create({
      fulfillmentMode: mode,
      location: { lat: place.lat, lng: place.lng },
      ...(delivery ? { dropoff: { lat: place.lat, lng: place.lng, label: place.label } } : {}),
      ...(wantsBackup ? { backupReceiver: { name: backupName.trim(), phone: backupPhone.trim() } } : {}),
      timeLimitMinutes: limit,
    });
    if (group && live.current.mounted && live.current.focused) router.replace({ pathname: "/express/group/[id]", params: { id: group.id, invite: "1" } });
  };

  const message = error ?? (attempted && (backupOk || !placeOk) ? blocker : null);
  const footer = (
    <View className="gap-2 border-t border-outline-subtle bg-surface px-4 pb-2 pt-2">
      {message ? (
        <Text className="text-caption text-error" accessibilityRole="alert">
          {message}
        </Text>
      ) : null}
      <PrimaryButton
        onPress={() => void start()}
        label={busy ? "Starting…" : "Start group"}
        busy={busy}
        disabled={busy}
        accessibilityHint={blocker ?? undefined}
      />
    </View>
  );

  return (
    <FormScreen scrollRef={scrollRef} footer={footer} contentContainerStyle={{ padding: 16, gap: 20, paddingBottom: 24 }}>
      <View className="flex-row items-center gap-3">
        <PrintSticker name="members" size={46} />
        <View className="min-w-0 flex-1 gap-1">
          <Text className="text-body-lg font-bold text-text-primary">Everyone adds their files</Text>
          <Text className="text-body text-text-secondary">You pay once. Others repay their share outside GRIDGO.</Text>
        </View>
      </View>

      <View className="gap-2">
        <Text className="text-body font-bold text-text-primary">How will you get the prints?</Text>
        <ChoiceChips
          label="How will you get the prints?"
          options={[
            { value: "pickup", label: "Pick up", icon: <PrintSticker name="bag" size={34} /> },
            { value: "delivery", label: "Deliver", icon: <QuickActionIcon name="track" disabled={false} size={34} /> },
          ]}
          value={(mode ?? "") as Mode}
          onChange={chooseMode}
        />
      </View>

      {mode ? (
        <View className="gap-2">
          <Text className="text-body font-bold text-text-primary">{delivery ? "Deliver to" : "Find shops near"}</Text>
          {mode === "pickup" ? (
            <Pressable
              onPress={() => void locateMe()}
              disabled={locating}
              accessibilityRole="radio"
              accessibilityState={{ selected: place != null && place.addressId == null }}
              className="min-h-12 flex-row items-center gap-3 rounded-card border border-outline bg-surface px-3"
            >
              <LocateFixed size={20} color={colors.textPrimary} strokeWidth={2} aria-hidden />
              <Text className="min-w-0 flex-1 text-body font-medium text-text-primary">{locating ? "Finding you…" : "Use my location"}</Text>
              {place && !place.addressId ? <Check size={18} color={colors.textPrimary} strokeWidth={2.5} aria-hidden /> : null}
            </Pressable>
          ) : null}
          {!delivery && locateNote ? <Text className="text-caption text-error">{locateNote}</Text> : null}
          {addressError ? (
            <ErrorState
              label="Saved places"
              body={addressError}
              onRetry={() => {
                setAddressError(null);
                readAddresses(() => live.current.mounted && live.current.focused);
              }}
            />
          ) : null}
          {(addresses ?? []).map((address) => {
            const chosen = place?.addressId === address.id;
            return (
              <Pressable
                key={address.id}
                onPress={() =>
                  pickPlace({ lat: address.point.lat, lng: address.point.lng, label: address.addressLine || address.label, addressId: address.id })
                }
                accessibilityRole="radio"
                accessibilityState={{ selected: chosen }}
                className="min-h-12 flex-row items-center gap-3 rounded-card border border-outline bg-surface px-3 py-2"
              >
                <PrintSticker name="pin" size={26} />
                <View className="min-w-0 flex-1">
                  <Text className="text-body font-medium text-text-primary">
                    {address.label}
                  </Text>
                  <Text className="text-caption text-text-secondary">
                    {address.addressLine}
                  </Text>
                </View>
                {chosen ? <Check size={18} color={colors.textPrimary} strokeWidth={2.5} aria-hidden /> : null}
              </Pressable>
            );
          })}
          <Pressable
            onPress={() => router.push("/saved-place")}
            accessibilityRole="button"
            className="min-h-11 flex-row items-center gap-3 px-3"
          >
            <Plus size={20} color={colors.textPrimary} strokeWidth={2} aria-hidden />
            <Text className="shrink text-body font-medium text-text-primary">Add a place</Text>
          </Pressable>
        </View>
      ) : null}

      {delivery ? (
        <View
          className="gap-3"
          onLayout={(event) => {
            backupTop.current = event.nativeEvent.layout.y;
            if (backupOpen && revealBackup.current) {
              revealBackup.current = false;
              focusBackup();
            }
          }}
        >
          <Pressable
            onPress={() => setBackupOpen(!backupOpen)}
            accessibilityRole="button"
            accessibilityLabel="Backup receiver"
            accessibilityState={{ expanded: backupOpen }}
            accessibilityHint="Someone who can accept the delivery if you are unavailable"
            className="gg-touch flex-row items-center gap-2"
          >
            <View className="min-w-0 flex-1 gap-0.5">
              <Text className="text-body font-bold text-text-primary">Backup receiver</Text>
              <Text className="text-caption text-text-secondary">
                {backupOpen ? "They can accept delivery if you’re unavailable." : wantsBackup ? (backupOk ? backupName.trim() : "Details incomplete") : "Optional"}
              </Text>
            </View>
            {backupOpen ? <ChevronUp color={colors.textSecondary} size={20} aria-hidden /> : <ChevronDown color={colors.textSecondary} size={20} aria-hidden />}
          </Pressable>
          {backupOpen ? (
            <>
              <FormField label="Name" error={attempted && wantsBackup && !backupName.trim() ? "Enter their name." : null}>
                <TextField
                  inputRef={backupNameRef}
                  value={backupName}
                  onChangeText={setBackupName}
                  maxLength={100}
                  placeholder="Their name"
                  accessibilityLabel="Backup name"
                  returnKeyType="next"
                  onSubmitEditing={() => backupPhoneRef.current?.focus()}
                />
              </FormField>
              <FormField label="Phone" error={attempted && wantsBackup && !phoneOk(backupPhone) ? "Enter their phone number." : null}>
                <TextField
                  inputRef={backupPhoneRef}
                  value={backupPhone}
                  onChangeText={setBackupPhone}
                  placeholder="0917 123 4567"
                  accessibilityLabel="Backup phone"
                  keyboardType="phone-pad"
                  maxLength={24}
                />
              </FormField>
              {wantsBackup ? (
                <Pressable
                  accessibilityRole="button"
                  className="gg-touch justify-center"
                  onPress={() => {
                    setBackupName("");
                    setBackupPhone("");
                    setBackupOpen(false);
                  }}
                >
                  <Text className="text-button text-text-secondary">Remove backup receiver</Text>
                </Pressable>
              ) : null}
            </>
          ) : null}
        </View>
      ) : null}

      <View className="gap-2">
        <Text className="text-body font-bold text-text-primary">Time to add files</Text>
        <ChoiceChips
          label="Time to add files"
          options={GROUP_TIME_LIMITS.map((minutes) => ({ value: String(minutes), label: `${minutes} min` }))}
          value={String(limit)}
          onChange={(next) => setLimit(Number(next) as GroupTimeLimit)}
        />
        <Text className="text-caption text-text-secondary">Checkout opens when time is up. There’s no charge to start.</Text>
      </View>

      <View accessible accessibilityLabel="Split in the app. Coming soon" className="flex-row flex-wrap items-center justify-between gap-2 border-t border-outline-subtle pt-3">
        <Text className="text-caption text-text-secondary">Split in the app</Text>
        <Text className="text-caption font-medium text-text-secondary">Coming soon</Text>
      </View>
    </FormScreen>
  );
}
