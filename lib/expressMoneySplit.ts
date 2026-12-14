import { voucherDisplayName } from "@/lib/vouchers";

/**
 * The parts of an Express price that a client sees beside its total
 * (7AF18935). Express names GRIDGO's fee in pesos whatever the client fee
 * switch says, and a breakdown is only useful when it adds up: every surface
 * draws these parts only when printing + fee + extras + delivery − discounts
 * equals the total it shows, and otherwise draws the total alone.
 */
export type ExpressSplitDiscount = { label: string; minor: number };

export type ExpressSplit = {
  printingMinor: number;
  feeMinor: number;
  extrasMinor: number;
  deliveryMinor: number;
  discounts: ExpressSplitDiscount[];
  totalMinor: number;
};

function amount(value: number | null | undefined): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

/**
 * The split, or null when a part is unknown or the parts do not add up to
 * the total. `unnamedDiscount` names the one gap an API that sends the
 * discounted total without its discount leaves: parts above the total by a
 * positive amount become that discount row. Any other gap is never guessed.
 */
export function expressSplit(input: {
  printingMinor: number | null | undefined;
  feeMinor: number | null | undefined;
  extrasMinor?: number | null;
  deliveryMinor?: number | null;
  discounts?: { label: string; minor: number | null | undefined }[];
  totalMinor: number | null | undefined;
  unnamedDiscount?: string;
}): ExpressSplit | null {
  const printing = amount(input.printingMinor);
  const fee = amount(input.feeMinor);
  const total = amount(input.totalMinor);
  if (printing == null || fee == null || total == null) return null;
  const extras = Math.max(amount(input.extrasMinor) ?? 0, 0);
  const delivery = Math.max(amount(input.deliveryMinor) ?? 0, 0);
  const discounts: ExpressSplitDiscount[] = (input.discounts ?? [])
    .map((row) => ({ label: row.label, minor: amount(row.minor) ?? 0 }))
    .filter((row) => row.minor > 0);
  const gap = printing + fee + extras + delivery - discounts.reduce((sum, row) => sum + row.minor, 0) - total;
  if (gap > 0 && input.unnamedDiscount) discounts.push({ label: input.unnamedDiscount, minor: gap });
  else if (gap !== 0) return null;
  return { printingMinor: printing, feeMinor: fee, extrasMinor: extras, deliveryMinor: delivery, discounts, totalMinor: total };
}

/** The discounts a cart quote already took out of its total, as Pay names them. */
export function quoteDiscounts(quote: {
  organizationDiscountMinor?: number | null;
  memberPerkMinor?: number | null;
  voucherDiscountMinor?: number | null;
  voucher?: { name?: string | null } | null;
}): { label: string; minor: number | null | undefined }[] {
  return [
    { label: "Organization discount", minor: quote.organizationDiscountMinor },
    { label: "Member perk", minor: quote.memberPerkMinor },
    { label: voucherDisplayName(quote.voucher?.name), minor: quote.voucherDiscountMinor },
  ];
}

/**
 * An Express order's Printing on the shared order screen, split into the
 * shop's printing, its extras and GRIDGO's fee from `expressOrder.money`
 * (7AF18935). Null for a regular order, a zero fee, or figures that do not
 * make up the Printing the screen already draws; then it stays as it was.
 *
 * After a paid file replacement or other change, gridgo-api folds the change
 * into `money` while the order's own total stays the checkout's. When the
 * snapshot is the checkout Printing plus those paid changes, the split is
 * the combined one (`includesChangesMinor` set) and the screen must not add
 * the changes again.
 */
export function expressOrderPrinting(
  order: { expressOrder?: { money?: { printingMinor: number; extrasMinor?: number; gridgoFeeMinor: number } | null } | null },
  printingMinor: number | null,
  paidChangesMinor = 0,
): { printingMinor: number; extrasMinor: number; feeMinor: number; includesChangesMinor: number } | null {
  const money = order.expressOrder?.money;
  if (!money || printingMinor == null || !(money.gridgoFeeMinor > 0)) return null;
  const extras = money.extrasMinor ?? 0;
  const parts = money.printingMinor + extras + money.gridgoFeeMinor;
  const split = { printingMinor: money.printingMinor, extrasMinor: extras, feeMinor: money.gridgoFeeMinor };
  if (parts === printingMinor) return { ...split, includesChangesMinor: 0 };
  if (paidChangesMinor > 0 && parts === printingMinor + paidChangesMinor) return { ...split, includesChangesMinor: paidChangesMinor };
  return null;
}
