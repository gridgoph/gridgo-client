/**
 * Axis-grouped choice model for an Add products price-table listing
 * (`gridgo-api/docs/PRODUCT_TEMPLATES_API.md`).
 *
 * The server stores every priced box of a shop's table as one option in a
 * single required option group, carrying `specBinding.axes` (`row`, `column`,
 * and optional `extra`) alongside the listing's `table` layout. Unpriced boxes
 * never exist as options.
 *
 * This module turns that flat option list back into separate Row, Column (and
 * Extra when present) controls that:
 * - offer only rows, columns and extra values that have at least one priced box;
 * - filter every dependent axis to pairs the shop actually priced, in either
 *   direction (picking a row limits columns and picking a column limits rows);
 * - never trap a client on a chosen pair: switching an earlier-picked axis
 *   keeps compatible later axes and clears only incompatible ones;
 * - compute each choice's display price from GRIDGO's client figures (or the
 *   live rate fallback for older payloads), never raw shop amounts.
 */

import type {
  CatalogItem,
  CatalogOption,
  CatalogOptionGroup,
  CatalogTable,
  CatalogTableAxisEntry,
  CatalogTableRow,
} from "@/lib/api";
import { clientAmountMinor } from "@/lib/gridgoPrice";

export type TableAxisKey = "row" | "column" | "extra";

export type TableAxisSelection = {
  row: string | null;
  column: string | null;
  extra: string | null;
  /** Selection order, used so switching an earlier axis never traps the user. */
  order: TableAxisKey[];
};

export const EMPTY_AXIS_SELECTION: TableAxisSelection = {
  row: null,
  column: null,
  extra: null,
  order: [],
};

export type TableAxisChoice = {
  key: string;
  label: string;
  hint: string | null;
  /** Cheapest and priciest matching option at GRIDGO's client figure, or null if rate unread. */
  priceMinMinor: number | null;
  priceMaxMinor: number | null;
};

type BoundOption = {
  option: CatalogOption;
  axes: { row: string; column: string; extra: string | null };
};

export type TableChoiceModel = {
  group: CatalogOptionGroup;
  table: CatalogTable;
  hasExtra: boolean;
  rowHeader: string;
  columnHeader: string;
  extraHeader: string | null;
  rows: { key: string; label: string; hint: string | null }[];
  columns: { key: string; label: string; hint: string | null }[];
  extras: { key: string; label: string; hint: string | null }[];
  options: BoundOption[];
};

function formattedRows(rows: readonly CatalogTableRow[]): { key: string; label: string; hint: string | null }[] {
  const repeated = new Set(
    rows
      .filter((entry, index) => rows.findIndex((other) => other.label === entry.label) !== index)
      .map((entry) => entry.label),
  );
  return rows.map((entry) => {
    const needsHintInLabel = repeated.has(entry.label) && Boolean(entry.hint);
    const typeParts = needsHintInLabel ? [entry.label, entry.hint as string] : [entry.label];
    const shopName = entry.shopName?.trim() || null;
    const label = shopName
      ? `${shopName} (${typeParts.join(", ")})`
      : typeParts.length === 2
        ? `${typeParts[0]} (${typeParts[1]})`
        : typeParts[0];
    return {
      key: entry.key,
      label,
      hint: needsHintInLabel ? null : (entry.hint ?? null),
    };
  });
}

function formattedEntries(
  entries: readonly CatalogTableAxisEntry[],
): { key: string; label: string; hint: string | null }[] {
  return entries.map((entry) => ({
    key: entry.key,
    label: entry.label,
    hint: entry.hint ?? null,
  }));
}

/**
 * Returns the table-choice model when `item.table` and every option's
 * `specBinding.axes` align; returns null for legacy listings or partial reads
 * without `table` so callers keep the standard flat `OptionGroupPicker`.
 */
export function tableChoiceModel(
  item: Pick<CatalogItem, "table"> | null | undefined,
  group: CatalogOptionGroup,
): TableChoiceModel | null {
  const table = item?.table;
  if (!table || group.kind === "addon" || group.options.length === 0) return null;
  const rowKeys = new Set(table.rows.map((entry) => entry.key));
  const columnKeys = new Set(table.columns.map((entry) => entry.key));
  const hasExtra = Boolean(table.extraAxis && table.extraAxis.values.length > 0);
  const extraKeys = hasExtra ? new Set(table.extraAxis!.values.map((entry) => entry.key)) : null;

  const bound: BoundOption[] = [];
  for (const option of group.options) {
    const axes = option.specBinding?.axes;
    if (!axes || typeof axes.row !== "string" || typeof axes.column !== "string") return null;
    if (!rowKeys.has(axes.row) || !columnKeys.has(axes.column)) return null;
    const extra = hasExtra ? (typeof axes.extra === "string" ? axes.extra : null) : null;
    if (hasExtra && (!extra || !extraKeys!.has(extra))) return null;
    bound.push({ option, axes: { row: axes.row, column: axes.column, extra } });
  }

  return {
    group,
    table,
    hasExtra,
    rowHeader: table.rowHeader.trim() || "Size",
    columnHeader: table.columnHeader?.trim() || "Option",
    extraHeader: hasExtra ? (table.extraAxis!.label.trim() || "Option") : null,
    rows: formattedRows(table.rows),
    columns: formattedEntries(table.columns),
    extras: hasExtra ? formattedEntries(table.extraAxis!.values) : [],
    options: bound,
  };
}

/** The axes displayed for a table model, in sheet order. */
export function tableAxisList(model: TableChoiceModel): { axis: TableAxisKey; header: string }[] {
  const list: { axis: TableAxisKey; header: string }[] = [
    { axis: "row", header: model.rowHeader },
    { axis: "column", header: model.columnHeader },
  ];
  if (model.hasExtra && model.extraHeader) {
    list.push({ axis: "extra", header: model.extraHeader });
  }
  return list;
}

/**
 * GRIDGO's client unit price for one table box: `clientBasePriceMinor +
 * clientPriceModifierMinor` when the server sent client figures, else the
 * shop's `basePriceMinor + priceModifierMinor` marked up once.
 */
export function tableOptionClientPriceMinor(
  item: Pick<CatalogItem, "basePriceMinor" | "clientBasePriceMinor">,
  option: Pick<CatalogOption, "priceModifierMinor" | "clientPriceModifierMinor">,
  serviceFeeRateBps: number | null,
): number | null {
  if (
    Number.isSafeInteger(item.clientBasePriceMinor) &&
    Number.isSafeInteger(option.clientPriceModifierMinor)
  ) {
    return Math.max(0, (item.clientBasePriceMinor as number) + (option.clientPriceModifierMinor as number));
  }
  if (serviceFeeRateBps == null) return null;
  const shopPrice = Math.max(0, item.basePriceMinor + option.priceModifierMinor);
  return clientAmountMinor(shopPrice, serviceFeeRateBps);
}

function matchesConstraints(
  entry: BoundOption,
  axes: TableAxisSelection,
  constrainBy: readonly TableAxisKey[],
): boolean {
  for (const key of constrainBy) {
    const wanted = axes[key];
    if (wanted != null && entry.axes[key] !== wanted) return false;
  }
  return true;
}

/**
 * Priced choices available for `axis`, in the table's own order.
 *
 * If `axis` has not been picked yet, it is filtered by every axis already
 * picked. If `axis` has already been picked, it is filtered only by axes picked
 * before it, so the client can always switch their first choice cleanly.
 */
export function availableAxisChoices(
  model: TableChoiceModel,
  item: Pick<CatalogItem, "basePriceMinor" | "clientBasePriceMinor">,
  axes: TableAxisSelection,
  axis: TableAxisKey,
  serviceFeeRateBps: number | null,
): TableAxisChoice[] {
  const pickedIndex = axes.order.indexOf(axis);
  const constrainBy =
    pickedIndex >= 0 ? axes.order.slice(0, pickedIndex) : axes.order.filter((k) => k !== axis);
  const pool = model.options.filter((entry) => matchesConstraints(entry, axes, constrainBy));
  const entries = axis === "row" ? model.rows : axis === "column" ? model.columns : model.extras;

  const choices: TableAxisChoice[] = [];
  for (const entry of entries) {
    const matching = pool.filter((candidate) => candidate.axes[axis] === entry.key);
    if (matching.length === 0) continue;
    let priceMinMinor: number | null = null;
    let priceMaxMinor: number | null = null;
    let allPriced = true;
    for (const candidate of matching) {
      const price = tableOptionClientPriceMinor(item, candidate.option, serviceFeeRateBps);
      if (price == null) {
        allPriced = false;
        break;
      }
      priceMinMinor = priceMinMinor == null ? price : Math.min(priceMinMinor, price);
      priceMaxMinor = priceMaxMinor == null ? price : Math.max(priceMaxMinor, price);
    }
    choices.push({
      key: entry.key,
      label: entry.label,
      hint: entry.hint,
      priceMinMinor: allPriced ? priceMinMinor : null,
      priceMaxMinor: allPriced ? priceMaxMinor : null,
    });
  }
  return choices;
}

/** The unique matching option when every required axis is chosen, else null. */
export function resolveTableOption(
  model: TableChoiceModel,
  axes: TableAxisSelection,
): CatalogOption | null {
  if (!axes.row || !axes.column) return null;
  if (model.hasExtra && !axes.extra) return null;
  const found = model.options.find(
    (entry) =>
      entry.axes.row === axes.row &&
      entry.axes.column === axes.column &&
      (!model.hasExtra || entry.axes.extra === axes.extra),
  );
  return found?.option ?? null;
}

/** Restore axis picks from a stored option id (reopened cart line, reorder, draft). */
export function axisSelectionFromOption(
  model: TableChoiceModel,
  optionId: string | undefined,
): TableAxisSelection {
  if (!optionId) return EMPTY_AXIS_SELECTION;
  const found = model.options.find((entry) => entry.option.id === optionId);
  if (!found) return EMPTY_AXIS_SELECTION;
  return {
    row: found.axes.row,
    column: found.axes.column,
    extra: found.axes.extra,
    order: model.hasExtra ? ["row", "column", "extra"] : ["row", "column"],
  };
}

/**
 * Drop any held axis value that no longer matches a priced option (for
 * example after a live refresh removes a box), preserving compatible picks.
 */
export function sanitizeAxisSelection(
  model: TableChoiceModel,
  axes: TableAxisSelection,
): TableAxisSelection {
  const next: TableAxisSelection = { row: null, column: null, extra: null, order: [] };
  for (const key of axes.order) {
    if (key === "extra" && !model.hasExtra) continue;
    const value = axes[key];
    if (!value) continue;
    const probe: TableAxisSelection = { ...next, [key]: value };
    const probeOrder = [...next.order, key];
    if (model.options.some((entry) => matchesConstraints(entry, probe, probeOrder))) {
      next[key] = value;
      next.order = probeOrder;
    }
  }
  return next;
}

/**
 * Apply a tap on `axis` = `key`.
 *
 * - Tapping an already-chosen key deselects it (and drops any later axis that
 *   has no compatible priced option).
 * - Tapping a new key updates `axis`, preserves earlier axes, and retains any
 *   later axis only when a priced option still exists for the combination.
 */
export function pickTableAxis(
  model: TableChoiceModel,
  current: TableAxisSelection,
  axis: TableAxisKey,
  key: string,
): { next: TableAxisSelection; optionId: string | null } {
  const index = current.order.indexOf(axis);
  const next: TableAxisSelection = { row: null, column: null, extra: null, order: [] };

  if (current[axis] === key) {
    const remaining = current.order.filter((k) => k !== axis);
    for (const kept of remaining) {
      const candidate = current[kept];
      if (!candidate) continue;
      const probe: TableAxisSelection = { ...next, [kept]: candidate };
      const probeOrder = [...next.order, kept];
      if (model.options.some((entry) => matchesConstraints(entry, probe, probeOrder))) {
        next[kept] = candidate;
        next.order = probeOrder;
      }
    }
    return { next, optionId: resolveTableOption(model, next)?.id ?? null };
  }

  const predecessors = index >= 0 ? current.order.slice(0, index) : current.order;
  const followers = index >= 0 ? current.order.slice(index + 1) : [];

  for (const prev of predecessors) {
    const value = current[prev];
    if (value) {
      next[prev] = value;
      next.order.push(prev);
    }
  }
  next[axis] = key;
  next.order.push(axis);

  for (const later of followers) {
    const candidate = current[later];
    if (!candidate) continue;
    const probe: TableAxisSelection = { ...next, [later]: candidate };
    const probeOrder = [...next.order, later];
    if (model.options.some((entry) => matchesConstraints(entry, probe, probeOrder))) {
      next[later] = candidate;
      next.order = probeOrder;
    }
  }

  return { next, optionId: resolveTableOption(model, next)?.id ?? null };
}

/** Validation message for one missing axis control. */
export function axisChoiceMessage(header: string): string {
  const label = header.trim();
  if (!label || label.toLowerCase() === "option") return "Choose an option.";
  return `Choose an option for ${label}.`;
}
