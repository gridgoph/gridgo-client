import { ChevronRight, Plus } from "lucide-react-native";
import { useCallback, useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { router, useFocusEffect } from "expo-router";

import { AddressDeletion, DeleteAddressButton } from "@/components/AddressDeletion";
import { ErrorState } from "@/components/ErrorState";
import { TabSticker } from "@/components/TabSticker";
import { PrintSticker } from "@/components/PrintSticker";
import { FormScreen } from "@/components/FormScreen";
import { SkeletonBlock } from "@/components/Skeleton";
import { useThemeColors } from "@/hooks/useTheme";
import * as api from "@/lib/api";
import type { ClientAddress } from "@/lib/api";
import { SAVED_PLACES_READ_ERROR, userFacingError } from "@/lib/copy";
import { withoutRemoved } from "@/lib/addressDeletion";
import { groupSavedPlaces } from "@/lib/savedPlaces";
import { useAddressDeletion } from "@/store/addressDeletion";

/**
 * Saved Places — Grab's Home / Work / named list, GRIDGO chrome.
 *
 * Reached from Account. Tapping a row opens the same editor checkout uses;
 * it does not silently apply a drop-off. The trash at the end of a row asks
 * before it deletes (`store/addressDeletion.ts`).
 */
export default function SavedPlacesScreen() {
  const [addresses, setAddresses] = useState<ClientAddress[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setAddresses(await api.listAddresses());
      setError(null);
    } catch (caught) {
      setAddresses([]);
      setError(
        userFacingError(caught, SAVED_PLACES_READ_ERROR),
      );
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  // Re-read after every delete, so the list is GRIDGO's again.
  useEffect(
    () =>
      useAddressDeletion.subscribe((state, previous) => {
        if (state.version !== previous.version) void load();
      }),
    [load],
  );
  const removed = useAddressDeletion((state) => state.removed);

  const visible = withoutRemoved(addresses ?? [], removed);
  const grouped = groupSavedPlaces(visible);

  return (
    <FormScreen overScrollMode="never">
      <View className="gg-page gap-4 pb-10 pt-3">
        <Text className="text-body-lg text-text-secondary">
          Save a pin for faster checkout. Your delivery fee depends on its location.
        </Text>

        {error ? <ErrorState label="Saved places" body={error} onRetry={() => void load()} /> : null}

        <AddressDeletion owner="saved-places" />

        {addresses === null && !error ? (
          <View className="gap-3">
            <SkeletonBlock className="h-16 rounded-card" />
            <SkeletonBlock className="h-16 rounded-card" />
          </View>
        ) : (
          <View className="gap-3">
            {grouped.home ? (
              <PlaceRow
                address={grouped.home}
                all={visible}
                icon="home"
                onPress={() =>
                  router.push({ pathname: "/saved-place", params: { addressId: grouped.home!.id } })
                }
              />
            ) : (
              <InviteRow
                title="Add home"
                detail="Save your home address"
                icon="home"
                onPress={() => router.push({ pathname: "/saved-place", params: { preset: "home" } })}
              />
            )}
            {grouped.work ? (
              <PlaceRow
                address={grouped.work}
                all={visible}
                icon="work"
                onPress={() =>
                  router.push({ pathname: "/saved-place", params: { addressId: grouped.work!.id } })
                }
              />
            ) : (
              <InviteRow
                title="Add work"
                detail="Save your workplace address"
                icon="work"
                onPress={() => router.push({ pathname: "/saved-place", params: { preset: "work" } })}
              />
            )}
          </View>
        )}

        {grouped.named.length ? (
          <View className="gap-3">
            <Text className="text-overline text-text-muted">YOUR PLACES</Text>
            {grouped.named.map((address) => (
              <PlaceRow
                key={address.id}
                address={address}
                all={visible}
                icon="named"
                onPress={() =>
                  router.push({ pathname: "/saved-place", params: { addressId: address.id } })
                }
              />
            ))}
          </View>
        ) : null}

        <InviteRow
          title="Add a new place"
          detail="Search, pin, and name it"
          icon="add"
          onPress={() => router.push("/saved-place")}
        />
      </View>
    </FormScreen>
  );
}

function PlaceRow({
  address,
  all,
  icon,
  onPress,
}: {
  address: ClientAddress;
  all: ClientAddress[];
  icon: "home" | "work" | "named";
  onPress: () => void;
}) {
  const colors = useThemeColors();
  return (
    <View className="gg-card-flush flex-row items-center pr-2">
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={address.isDefault ? `${address.label}, default address` : address.label}
        accessibilityHint="Opens this place so you can confirm the pin and street"
        className="min-w-0 flex-1 flex-row items-center gap-3 p-4"
      >
        {({ pressed }) => (
          <>
            <PlaceIcon kind={icon} color={colors.textMuted} />
            <View className="min-w-0 flex-1">
              <View className="flex-row flex-wrap items-center gap-2">
                <Text className="max-w-full text-body-lg font-bold text-text-primary">{address.label}</Text>
                {address.isDefault ? (
                  <Text className="rounded-pill bg-surface-variant px-2 text-caption text-text-secondary">
                    Default
                  </Text>
                ) : null}
              </View>
              {address.addressLine.trim() !== address.label.trim() ? (
                <Text className="text-body text-text-secondary">{address.addressLine}</Text>
              ) : null}
            </View>
            <ChevronRight
              size={20}
              color={colors.textMuted}
              aria-hidden
            />
            {pressed ? <View pointerEvents="none" className="gg-pressed absolute inset-0" /> : null}
          </>
        )}
      </Pressable>
      <DeleteAddressButton owner="saved-places" address={address} all={all} />
    </View>
  );
}

function InviteRow({
  title,
  detail,
  icon,
  onPress,
}: {
  title: string;
  detail: string;
  icon: "home" | "work" | "add";
  onPress: () => void;
}) {
  const colors = useThemeColors();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityHint={detail}
      className="gg-card-flush flex-row items-center gap-3 p-4"
    >
      {({ pressed }) => (
        <>
          <PlaceIcon kind={icon} color={colors.textPrimary} />
          <View className="min-w-0 flex-1">
            <Text className="max-w-full text-body-lg font-bold text-text-primary">{title}</Text>
            <Text className="text-body text-text-secondary">{detail}</Text>
          </View>
          <ChevronRight
            size={20}
            color={colors.textMuted}
            aria-hidden
          />
          {pressed ? <View pointerEvents="none" className="gg-pressed absolute inset-0" /> : null}
        </>
      )}
    </Pressable>
  );
}

function PlaceIcon({
  kind,
  color,
}: {
  kind: "home" | "work" | "named" | "add";
  color: string;
}) {
  if (kind === "home") return <TabSticker name="home" focused size={32} />;
  if (kind === "add") return <Plus size={24} color={color} strokeWidth={2} aria-hidden />;
  return <PrintSticker name={kind === "work" ? "building" : "pin"} size={32} />;
}
