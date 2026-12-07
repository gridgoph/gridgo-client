import { useEffect, useMemo } from "react";
import { Platform, useWindowDimensions } from "react-native";

import { PrinterMapFrame } from "@/components/express/PrinterMapFrame";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { useThemeColors, useThemeName } from "@/hooks/useTheme";
import type { ExpressPrinterLocation, ExpressShop } from "@/lib/api";
import { printerMapModel } from "@/lib/mapHtml";
import { pinGroupsByZoom } from "@/lib/pinGroups";
import { directoryPins, framedDirectoryIds, framedPrinterIds, homeAreas, isExpressUnavailable, printerPins } from "@/lib/printerMap";
import { useBarangayAreas } from "@/store/barangayAreas";
import type { ExpressPlace } from "@/store/express";

/**
 * The full-screen map on Express "Who prints it?" (gridgo-client#478, report
 * 1A336F51): the client's place as a blue dot, every printer as a chip with
 * this order's total, home printers as a dashed circle over their barangay.
 * A tap on a chip opens that printer's card; nothing is picked by the map.
 */
export function PrinterMap({
  place,
  cards,
  locations,
  selectedId,
  minimumMinor,
  padBottom,
  recenterKey,
  onPrinter,
  pending = null,
  onLongPress,
  searching = false,
  paused = false,
}: {
  place: ExpressPlace | null;
  cards: ExpressShop[];
  locations?: ExpressPrinterLocation[];
  selectedId: string | null;
  /** Under the Deliver minimum every chip says "₱50 min" instead of a total. */
  minimumMinor: number | null;
  /** How much of the map's foot the bottom panel covers. */
  padBottom: number;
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
    () => locations ? directoryPins(locations, areas) : printerPins(cards, { selectedId, areas, minimumMinor }),
    [cards, locations, selectedId, areas, minimumMinor],
  );
  // Chips that would overlap become one numbered pin, worked out once per set
  // of pins for every zoom, so panning never regroups.
  const groups = useMemo(() => pinGroupsByZoom(pins, { textScale }), [pins, textScale]);
  // The first view frames printers that can take the job; greyed shops are
  // framed only when they are all the map has (gridgo-client#498).
  const frame = useMemo(() => {
    if (locations) return framedDirectoryIds(pins, place);
    const able = cards.filter((card) => !isExpressUnavailable(card));
    return framedPrinterIds(able.length ? able : cards, pins);
  }, [locations, cards, pins, place]);
  const model = printerMapModel({
    theme,
    place,
    printers: pins,
    routeColor: colors.actionYellow,
    padBottom,
    recenterKey,
    frame,
    longPress: onLongPress != null,
    pending,
    searching,
    reduceMotion,
    groups,
  });
  return <PrinterMapFrame model={model} onPrinter={onPrinter} onLongPress={onLongPress} />;
}
