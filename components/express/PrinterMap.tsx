import { memo, useCallback, useEffect, useMemo, useState } from "react";
import { Platform, useWindowDimensions, View } from "react-native";

import { PinGroupList } from "@/components/express/PinGroupList";
import { PrinterMapFrame } from "@/components/express/PrinterMapFrame";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { useThemeColors, useThemeName } from "@/hooks/useTheme";
import type { ExpressPrinterLocation, ExpressShop } from "@/lib/api";
import type { DeliveryPause } from "@/lib/gridgoHours";
import { printerMapModel } from "@/lib/mapHtml";
import { pinGroupsFor } from "@/lib/pinGroups";
import { directoryPins, framedDirectoryIds, framedPrinterIds, groupListRows, homeAreas, isExpressUnavailable, printerPins } from "@/lib/printerMap";
import { useBarangayAreas } from "@/store/barangayAreas";
import type { ExpressPlace } from "@/store/express";

/** The locate button over the map's top right corner (PrinterStep: top-4, right-4, h-14, w-14): fans and selected pins keep clear of it. */
const LOCATE_BUTTON_FOOT = 72;
const LOCATE_BUTTON_INSET = { width: LOCATE_BUTTON_FOOT, height: LOCATE_BUTTON_FOOT };

/**
 * The full-screen map on Express "Who prints it?" (gridgo-client#478, report
 * 1A336F51): the client's place as a blue dot, every printer as a chip with
 * this order's total, home printers as a dashed circle over their barangay.
 * A tap on a chip opens that printer's card; nothing is picked by the map.
 */
export const PrinterMap = memo(function PrinterMap({
  place,
  cards,
  locations,
  selectedId,
  minimumMinor,
  deliveryMinimumMinor = null,
  frameSinglePrinter,
  padBottom,
  recenterKey,
  onPrinter,
  pending = null,
  onLongPress,
  searching = false,
  paused = false,
  pause = null,
}: {
  place: ExpressPlace | null;
  cards: ExpressShop[];
  locations?: ExpressPrinterLocation[];
  selectedId: string | null;
  /** Under the Deliver minimum every chip says "₱50 min" instead of a total. */
  minimumMinor: number | null;
  /** GRIDGO's Deliver minimum: a shop it marked under it reads "₱50 min", never Closed (gridgo-client#574). */
  deliveryMinimumMinor?: number | null;
  /** How much of the map's foot the bottom panel covers. */
  padBottom: number;
  frameSinglePrinter?: boolean;
  recenterKey: number;
  onPrinter: (id: string) => void;
  /** The long-pressed spot waiting for "Use this spot?". */
  pending?: { lat: number; lng: number } | null;
  /** A long press on the map moves where the printers are found from (gridgo-client#499). */
  onLongPress?: (point: { lat: number; lng: number }) => void;
  /** Still looking for this place's printers: rings round the place, any old pins dimmed (gridgo-client#546). */
  searching?: boolean;
  /** The screen is covered or the app is in the background: the rings rest, as under reduce motion. */
  paused?: boolean;
  /** GRIDGO's delivery not running, on Deliver: an ambiguous greyed shop reads No delivery now (C12). */
  pause?: DeliveryPause | null;
}) {
  const colors = useThemeColors();
  const theme = useThemeName() === "dark" ? "dark" : "light";
  const reduceMotion = useReducedMotion() || paused;
  const areas = useBarangayAreas((state) => state.centres);
  const names = homeAreas(cards).join("|");
  // Android's WebView sets its text at the phone's font size; iOS's does not.
  const { fontScale } = useWindowDimensions();
  const textScale = Platform.OS === "android" ? fontScale : 1;

  useEffect(() => {
    if (names) useBarangayAreas.getState().locate(names.split("|"));
  }, [names]);

  const pins = useMemo(
    () => locations
      ? directoryPins(locations, areas, pause)
      : printerPins(cards, { selectedId, areas, minimumMinor, deliveryMinimumMinor, pause }),
    [cards, locations, selectedId, areas, minimumMinor, deliveryMinimumMinor, pause],
  );
  // Chips that would overlap become one numbered pin, worked out for every
  // zoom, so panning never regroups. The parent hands over a fresh card list
  // on each render; pinGroupsFor keeps the last answer while the pins say
  // the same things.
  const groups = pinGroupsFor(pins, { textScale });
  // A building with more shops than a fan can show lists them instead.
  const [listIds, setListIds] = useState<string[] | null>(null);
  const [mapHeight, setMapHeight] = useState(0);
  const listRows = listIds && !searching ? groupListRows(pins, listIds) : [];
  // The first view frames printers that can take the job; greyed shops are
  // framed only when they are all the map has (gridgo-client#498).
  const frame = useMemo(() => {
    if (locations) return framedDirectoryIds(pins, place);
    const able = cards.filter((card) => !isExpressUnavailable(card));
    return framedPrinterIds(able.length ? able : cards, pins);
  }, [locations, cards, pins, place]);
  const hasLongPress = onLongPress != null;
  const model = useMemo(
    () =>
      printerMapModel({
        theme,
        place,
        printers: pins,
        routeColor: colors.actionYellow,
        frameSinglePrinter,
        padBottom,
        recenterKey,
        frame,
        longPress: hasLongPress,
        pending,
        searching,
        reduceMotion,
        groups,
        fanInsetTop: LOCATE_BUTTON_FOOT,
        locateInset: LOCATE_BUTTON_INSET,
      }),
    [theme, place, pins, colors.actionYellow, frameSinglePrinter, padBottom, recenterKey, frame, hasLongPress, pending, searching, reduceMotion, groups],
  );
  const pick = useCallback(
    (id: string) => {
      setListIds(null);
      onPrinter(id);
    },
    [onPrinter],
  );
  return (
    <View className="flex-1" onLayout={(event) => setMapHeight(event.nativeEvent.layout.height)}>
      <PrinterMapFrame model={model} onPrinter={pick} onLongPress={onLongPress} onGroup={setListIds} />
      {listRows.length ? <PinGroupList
          rows={listRows}
          bottom={padBottom}
          // Between the bottom panel and the locate button: it scrolls rather than covering the controls.
          maxHeight={mapHeight ? Math.max(120, mapHeight - padBottom - LOCATE_BUTTON_FOOT - 16) : 240}
          onPick={pick}
          onClose={() => setListIds(null)}
        /> : null}
    </View>
  );
});
