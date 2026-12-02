import { useEffect, useMemo } from "react";

import { PrinterMapFrame } from "@/components/express/PrinterMapFrame";
import { useThemeColors, useThemeName } from "@/hooks/useTheme";
import type { ExpressShop } from "@/lib/api";
import { printerMapModel } from "@/lib/mapHtml";
import { framedPrinterIds, homeAreas, isExpressUnavailable, printerPins } from "@/lib/printerMap";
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
  selectedId,
  minimumMinor,
  padBottom,
  recenterKey,
  onPrinter,
  pending = null,
  onLongPress,
}: {
  place: ExpressPlace | null;
  cards: ExpressShop[];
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
}) {
  const colors = useThemeColors();
  const theme = useThemeName() === "dark" ? "dark" : "light";
  const areas = useBarangayAreas((state) => state.centres);
  const names = homeAreas(cards).join("|");

  useEffect(() => {
    if (names) useBarangayAreas.getState().locate(names.split("|"));
  }, [names]);

  const pins = useMemo(
    () => printerPins(cards, { selectedId, areas, minimumMinor }),
    [cards, selectedId, areas, minimumMinor],
  );
  // The first view frames printers that can take the job; greyed shops are
  // framed only when they are all the map has (gridgo-client#498).
  const frame = useMemo(() => {
    const able = cards.filter((card) => !isExpressUnavailable(card));
    return framedPrinterIds(able.length ? able : cards, pins);
  }, [cards, pins]);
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
  });
  return <PrinterMapFrame model={model} onPrinter={onPrinter} onLongPress={onLongPress} />;
}
