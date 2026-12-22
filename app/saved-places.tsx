import { router, useFocusEffect } from "expo-router";
import { Plus } from "lucide-react-native";
import { useCallback, useRef, useState } from "react";
import { Text, View } from "react-native";

import { DestinationRow, RowGroup } from "@/components/AccountRows";
import { AddressDeletion, DeleteAddressButton } from "@/components/AddressDeletion";
import { ErrorState } from "@/components/ErrorState";
import { FormScreen } from "@/components/FormScreen";
import { PrintSticker } from "@/components/PrintSticker";
import { SkeletonBlock } from "@/components/Skeleton";
import { TabSticker } from "@/components/TabSticker";
import { useThemeColors } from "@/hooks/useTheme";
import { withoutRemoved } from "@/lib/addressDeletion";
import * as api from "@/lib/api";
import { SAVED_PLACES_READ_ERROR, userFacingError } from "@/lib/copy";
import { groupSavedPlaces } from "@/lib/savedPlaces";
import { useAddressDeletion } from "@/store/addressDeletion";
import { useSession } from "@/store/session";

export default function SavedPlacesScreen() {
  const owner = useSession((state) => state.user?.id);
  return <SavedPlaces key={owner} />;
}

function SavedPlaces() {
  const colors = useThemeColors();
  const [addresses, setAddresses] = useState<api.ClientAddress[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const current = useRef<symbol | null>(null);
  const removed = useAddressDeletion((state) => state.removed);

  const load = useCallback(async () => {
    const request = Symbol();
    current.current = request;
    setError(null);
    try {
      const next = await api.listAddresses();
      if (current.current === request) setAddresses(next);
    } catch (caught) {
      if (current.current === request) setError(userFacingError(caught, SAVED_PLACES_READ_ERROR));
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
      const unsubscribe = useAddressDeletion.subscribe((state, previous) => {
        if (state.version !== previous.version) void load();
      });
      return () => {
        current.current = null;
        unsubscribe();
      };
    }, [load]),
  );

  const visible = withoutRemoved(addresses ?? [], removed);
  const { home, work, named } = groupSavedPlaces(visible);
  const places = [home, work, ...named]
    .filter((place): place is api.ClientAddress => !!place)
    .sort((a, b) => Number(b.isDefault) - Number(a.isDefault));

  return (
    <FormScreen overScrollMode="never">
      <View className="gg-page gap-4 pb-8 pt-3">
        <Text className="text-body text-text-secondary">Your delivery fee depends on the map pin.</Text>
        <AddressDeletion owner="saved-places" />
        {error ? <ErrorState label="Saved places" body={error} onRetry={() => void load()} /> : null}
        {addresses === null && !error ? (
          <View className="gap-3">
            <SkeletonBlock className="h-20 rounded-card" />
            <SkeletonBlock className="h-32 rounded-card" />
          </View>
        ) : null}
        {places.length ? (
          <RowGroup label="Saved places">
            {places.map((address) => {
              const line = address.addressLine.trim() !== address.label.trim() ? address.addressLine : undefined;
              const title = address.isDefault ? `${address.label}, default address` : address.label;
              return (
                <View key={address.id} className="flex-row items-center gap-1">
                  <View className="min-w-0 flex-1">
                    <DestinationRow
                      title={address.label}
                      label={title}
                      detail={line}
                      previewLines={3}
                      value={line}
                      hint="Check the pin or save a copy"
                      badge={address.isDefault ? "Default" : undefined}
                      leading={address === home ? <TabSticker name="home" focused size={30} /> : (
                        <PrintSticker name={address === work ? "building" : "pin"} size={30} />
                      )}
                      onPress={() => router.push({ pathname: "/saved-place", params: { addressId: address.id } })}
                    />
                  </View>
                  <DeleteAddressButton owner="saved-places" address={address} all={visible} />
                </View>
              );
            })}
          </RowGroup>
        ) : null}

        {addresses || error ? (
          <RowGroup label="Add places">
            {addresses && !home ? (
              <DestinationRow
                leading={<TabSticker name="home" focused size={30} />}
                title="Add home"
                onPress={() => router.push({ pathname: "/saved-place", params: { preset: "home" } })}
              />
            ) : null}
            {addresses && !work ? (
              <DestinationRow
                leading={<PrintSticker name="building" size={30} />}
                title="Add work"
                onPress={() => router.push({ pathname: "/saved-place", params: { preset: "work" } })}
              />
            ) : null}
            <DestinationRow
              leading={<Plus size={30} color={colors.textPrimary} aria-hidden />}
              title="Add a new place"
              hint="Search, pin and name a place"
              onPress={() => router.push("/saved-place")}
            />
          </RowGroup>
        ) : null}
      </View>
    </FormScreen>
  );
}
