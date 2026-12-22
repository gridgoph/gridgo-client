import { CheckboxRow } from "@/components/form/CheckboxRow";
import { formatPhp } from "@/lib/api";

/** Asked once a total moved at Place order, where the order has no approval of its own to ask for again. */
export function NewTotalCheck({ totalMinor, onAgree, disabled }: { totalMinor: number | null; onAgree: () => void; disabled?: boolean }) {
  return (
    <CheckboxRow
      checked={false}
      onChange={(next) => { if (next) onAgree(); }}
      disabled={disabled}
      label={totalMinor == null ? "I agree to the new amounts" : `I agree to the new total of ${formatPhp(totalMinor)}`}
    />
  );
}
