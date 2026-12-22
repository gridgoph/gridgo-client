import { Check } from "lucide-react-native";
import { useCallback, useEffect, useRef, useState } from "react";
import { Keyboard, Pressable, Text, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";

import { AddressDeletion, DeleteAddressButton } from "@/components/AddressDeletion";
import { DropoffDetails } from "@/components/DropoffDetails";
import { DropoffLocator } from "@/components/DropoffLocator";
import { ErrorState } from "@/components/ErrorState";
import { FormScreen } from "@/components/FormScreen";
import { PrintSticker } from "@/components/PrintSticker";
import { PrimaryButton } from "@/components/PrimaryButton";
import { useDropoffEditor } from "@/hooks/useDropoffEditor";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { useThemeColors } from "@/hooks/useTheme";
import * as api from "@/lib/api";
import type { ClientAddress, OrderPoint } from "@/lib/api";
import { withoutRemoved } from "@/lib/addressDeletion";
import { userFacingError } from "@/lib/copy";
import { prefetchMatch } from "@/lib/matchPrefetch";
import { deliveryChoice } from "@/lib/requestFulfilment";
import { useAddressDeletion } from "@/store/addressDeletion";
import { useCart } from "@/store/cart";
import { useJobDeadline } from "@/store/jobDeadline";
import { useJobFulfilment } from "@/store/jobFulfilment";
import { withJobRanking } from "@/store/orderRanking";

// A step that throws while drawing shows a way on instead of closing the app.
export { OrderFlowErrorBoundary as ErrorBoundary } from "@/components/OrderFlowErrorBoundary";

/**
 * Where is this going?
 *
 * Asked before the match when it changes the match: a client who put distance
 * first is asking GRIDGO to pick the nearest press, and the matcher refuses
 * without a drop-off because "nearest" has no meaning until it knows what it is
 * near. Everyone else is asked at checkout instead, where the address is needed
 * for the delivery charge rather than for the choice of shop.
 *
 * Search and Use my location fill the pin GRIDGO prices from so nobody has to
 * hunt Davao by hand. Tapping a saved row still applies the drop-off and
 * continues. Permission is never asked on open.
 */
export default function WhereScreen() {
  const router = useRouter();
  const { subcategory, category, next } = useLocalSearchParams<{
    subcategory?: string;
    category?: string;
    next?: string;
  }>();

  const setDefaultDropoff = useCart((state) => state.setDefaultDropoff);
  const setJobFulfilment = useJobFulfilment((state) => state.set);
  const editor = useDropoffEditor();
  const scroll = useRef<{ scrollTo?: (options: { y: number; animated?: boolean }) => void }>(null);
  const reduced = useReducedMotion();
  const submitting = useRef(false);

  const [saved, setSaved] = useState<ClientAddress[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const load = useCallback(() => {
    return api.listAddresses().then((addresses) => {
      setSaved(addresses);
      setLoadError(null);
    }).catch((error) => {
      setSaved([]);
      setLoadError(
        userFacingError(
          error,
          "GRIDGO could not read your saved addresses. You can still set a new one.",
        ),
      );
    });
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const removed = useAddressDeletion((state) => state.removed);
  const deletions = useAddressDeletion((state) => state.version);
  useEffect(() => {
    if (deletions) void load();
  }, [deletions, load]);
  const listed = saved ? withoutRemoved(saved, removed) : null;

  /** Put the drop-off on the basket, then carry on where this came from. */
  const applyDropoff = useCallback(
    async (dropoff: OrderPoint) => {
      // From the delivery-or-pick-up step: the address belongs to this job's
      // match, not to the basket, which may be locked to another or not exist.
      if (next === "fulfilment") {
        setJobFulfilment(deliveryChoice(dropoff));
        router.back();
        return;
      }
      await setDefaultDropoff(dropoff);
      const target = next === "checkout" ? "/checkout" : "/request/match";
      if (target === "/request/match" && subcategory) {
        prefetchMatch(
          withJobRanking({
            subcategoryCode: subcategory,
            dropoff,
            deadline: useJobDeadline.getState().by,
          }),
        );
      }
      router.replace({
        pathname: target,
        params: subcategory ? { subcategory, category: category ?? "" } : {},
      });
    },
    [setDefaultDropoff, setJobFulfilment, router, next, subcategory, category],
  );

  const chooseSaved = async (address: ClientAddress) => {
    if (submitting.current) return;
    submitting.current = true;
    setBusy(true);
    setSaveError(null);
    try {
      await applyDropoff({ ...address.point, label: address.addressLine });
    } catch (error) {
      setSaveError(
        userFacingError(error, "GRIDGO could not use that address. Try again in a moment."),
      );
      submitting.current = false;
      setBusy(false);
    }
  };

  const saveAndGo = async () => {
    if (submitting.current) return;
    editor.setTouched(true);
    if (!editor.ready || !editor.point) {
      if ((!editor.point || editor.outside) && !editor.locating && !editor.reversing) {
        Keyboard.dismiss();
        scroll.current?.scrollTo?.({ y: 0, animated: !reduced });
      }
      return;
    }
    submitting.current = true;
    setBusy(true);
    setSaveError(null);
    try {
      const address = await api.saveAddress({
        // An unnamed place is still labelled, so the list can be read next
        // time. GRIDGO caps a label at 80 characters and a composed Davao
        // address can run past that, so it is trimmed rather than refused.
        label: editor.saveLabel,
        addressLine: editor.addressLine,
        point: { ...editor.point, label: editor.addressLine },
        isDefault: (listed?.length ?? 0) === 0,
      });
      await applyDropoff({ ...address.point, label: address.addressLine });
    } catch (error) {
      setSaveError(
        userFacingError(error, "GRIDGO could not save that address. Try again in a moment."),
      );
      submitting.current = false;
      setBusy(false);
    }
  };

  return (
    <FormScreen scrollRef={scroll}>
      <View className="gg-page gap-5 pb-8 pt-2">
        <View className="gap-1">
          <Text className="text-h2 text-text-primary" accessibilityRole="header">Pin your drop-off</Text>
          {next === "fulfilment" ? null : (
            <Text className="text-body text-text-secondary">
              {next === "checkout"
                ? "Your delivery fee depends on the distance from the printer."
                : "We’ll use this pin to find the nearest printer."}
            </Text>
          )}
          {editor.touched && !editor.locating && (!editor.point || editor.outside) ? (
            <Text accessibilityLiveRegion="polite" accessibilityRole="alert" className="text-body text-error">
              {editor.outside ? "Move the pin inside Davao City." : "Search or tap the map to set a pin."}
            </Text>
          ) : null}
        </View>

        <DropoffLocator editor={editor} />

        {editor.notice ? <Text className="text-body text-text-secondary">{editor.notice}</Text> : null}

        {loadError ? (
          <ErrorState label="Saved addresses" body={loadError} onRetry={() => void load()} />
        ) : null}

        {listed?.length ? (
          <View className="gap-3">
            <Text className="text-overline text-text-muted">YOUR ADDRESSES</Text>
            {listed.map((address) => (
              <SavedAddressRow
                key={address.id}
                address={address}
                all={listed}
                disabled={busy}
                onUse={() => void chooseSaved(address)}
              />
            ))}
          </View>
        ) : null}

        <AddressDeletion owner="where" />

        <DropoffDetails editor={editor} />

        {saveError ? <Text className="text-body text-error">{saveError}</Text> : null}

        <View className="gap-3">
          <PrimaryButton
            label={
              busy ? "Saving…" : next === "checkout" || next === "fulfilment" ? "Save this address" : "Find my printer"
            }
            onPress={() => void saveAndGo()}
            disabled={busy}
          />
          {editor.touched && (editor.locating || editor.reversing) ? (
            <Text className="text-center text-caption text-text-secondary" accessibilityLiveRegion="polite">
              Checking this pin…
            </Text>
          ) : null}
        </View>
      </View>
    </FormScreen>
  );
}

function SavedAddressRow({
  address,
  all,
  disabled,
  onUse,
}: {
  address: ClientAddress;
  all: ClientAddress[];
  disabled: boolean;
  onUse: () => void;
}) {
  const colors = useThemeColors();

  return (
    <View
      className={
        disabled
          ? "gg-card-flush gg-disabled flex-row items-center pr-2"
          : "gg-card-flush flex-row items-center pr-2"
      }
    >
      <Pressable
        onPress={onUse}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel={`Deliver to ${address.label}`}
        accessibilityHint={address.addressLine}
        accessibilityState={{ disabled }}
        className="min-w-0 flex-1 flex-row items-center gap-3 p-4"
      >
        {({ pressed }) => (
          <>
            <PrintSticker name="pin" size={26} />
            <View className="min-w-0 flex-1">
              <Text className="text-body-lg font-medium text-text-primary">{address.label}</Text>
              {address.addressLine.trim() !== address.label.trim() ? (
                <Text className="text-body text-text-secondary">{address.addressLine}</Text>
              ) : null}
            </View>
            {address.isDefault ? (
              <Check size={18} color={colors.textPrimary} strokeWidth={2.5} />
            ) : null}
            {pressed ? <View pointerEvents="none" className="gg-pressed absolute inset-0" /> : null}
          </>
        )}
      </Pressable>
      <DeleteAddressButton owner="where" address={address} all={all} disabled={disabled} />
    </View>
  );
}
