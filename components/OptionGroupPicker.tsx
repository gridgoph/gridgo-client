import { SecondaryButton } from "@/components/SecondaryButton";
import { OptionHeading, OptionMarker } from "@/components/OptionControls";
import { Pressable, Text, useWindowDimensions, View } from "react-native";

import { formatPhp, type CatalogOption, type CatalogOptionGroup } from "@/lib/api";
import { clientAmountMinor } from "@/lib/gridgoPrice";
import { useServiceFeeRateBps } from "@/store/platformSettings";

type Props = {
  group: CatalogOptionGroup;
  /** The modifier is per this unit, not the configured job total. */
  priceUnit?: string;
  /** Step number for a required spec group; null for an add-on. */
  step: number | null;
  selectedId: string | undefined;
  onSelect: (optionId: string | null) => void;
  /** After a continue tap: what this group still needs. */
  error?: string | null;
};

/**
 * One group of the shop's order sheet, with the boxes tickable.
 *
 * The supplier app draws this same sheet empty, as a preview, with a circle
 * where a client must answer and a square where they may skip. Those shapes are
 * kept here and filled in, so a shop that checked its own listing recognises
 * exactly what its client is looking at.
 *
 * Money sits in one right-aligned column. A step that costs nothing extra says
 * "Included" rather than "+₱0.00": the client is choosing a spec, not reading a
 * price list, and a column of zeroes buries the two rows that do cost more.
 *
 * Every group is single-select, which is what the platform supports. An add-on
 * can be unticked by tapping it again, because "no lamination" is a real answer
 * and there is nowhere else to give it.
 */
export function OptionGroupPicker({ group, priceUnit, step, selectedId, onSelect, error }: Props) {
  const unavailable = Boolean(selectedId) && !group.options.some((option) => option.id === selectedId);

  return (
    <View className="gap-2">
      <OptionHeading step={step} name={group.name} required={group.required} />
      {group.helpText ? (
        <Text className="text-caption text-text-secondary">{group.helpText}</Text>
      ) : null}

      {unavailable ? (
        <View className="gap-2">
          <Text className="text-body text-text-secondary">
            Your selected option is no longer available.
          </Text>
          <SecondaryButton label="Remove unavailable selection" onPress={() => onSelect(null)} />
        </View>
      ) : null}

      <View
        className={error ? "gg-card-flush border border-error" : "gg-card-flush"}
        testID={`option-group-${group.id}`}
      >
        {group.options.map((option, index) => (
          <OptionRow
            key={option.id}
            option={option}
            required={group.required}
            groupName={group.name}
            priceUnit={priceUnit}
            selected={option.id === selectedId}
            first={index === 0}
            onPress={() =>
              onSelect(option.id === selectedId && !group.required ? null : option.id)
            }
          />
        ))}
      </View>
      {error ? (
        <Text accessibilityRole="alert" className="text-caption text-error">
          {error}
        </Text>
      ) : null}
    </View>
  );
}

function OptionRow({
  option,
  required,
  groupName,
  priceUnit,
  selected,
  first,
  onPress,
}: {
  option: CatalogOption;
  required: boolean;
  groupName: string;
  priceUnit?: string;
  selected: boolean;
  first: boolean;
  onPress: () => void;
}) {
  // What this option adds is said at GRIDGO's price — the API's own client
  // figure (gridgo-api#132). An older payload is marked up here instead, and
  // until the rate is read the row shows no amount rather than the shop's own.
  const rate = useServiceFeeRateBps();
  const delta = optionClientDeltaMinor(option, rate);
  const { width, fontScale } = useWindowDimensions();
  const stack = width < 350 || fontScale > 1.2;
  const separateUnit = !stack && priceUnit && priceUnit.length > 9;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole={required ? "radio" : "checkbox"}
      accessibilityState={{ checked: selected }}
      // React Native Web drops accessibilityState.checked: without this the
      // web build's radios never said which one was chosen.
      aria-checked={selected}
      accessibilityLabel={`${option.label}, ${groupName}`}
      accessibilityValue={delta == null ? undefined : { text: modifierSpoken(delta, priceUnit) }}
      className={
        first
          ? "gg-touch flex-row items-center gap-3 px-4 py-3"
          : "gg-touch flex-row items-center gap-3 border-t border-outline-subtle px-4 py-3"
      }
    >
      {({ pressed }) => (
        <>
          <OptionMarker required={required} selected={selected} />
          <View className={stack
            ? "min-w-0 flex-1 gap-1"
            : "min-w-0 flex-1 flex-row items-center justify-between gap-2"}>
            <Text className={`${stack ? "" : "min-w-0 flex-1 "}text-body text-text-primary ${selected ? "font-bold" : ""}`}>
              {option.label}
            </Text>
            {delta == null ? null : (
              <Text className={`${stack ? "" : "max-w-[57%] text-right "}${delta
                ? "text-body font-medium text-text-primary" : "text-caption text-text-secondary"}`}>
                {modifierLine(delta, separateUnit ? undefined : priceUnit)}
                {delta !== 0 && separateUnit ? (
                  <Text className="text-caption text-text-secondary">{`\n${priceUnit}`}</Text>
                ) : null}
              </Text>
            )}
          </View>
          {pressed ? (
            <View pointerEvents="none" className="gg-pressed absolute inset-0" />
          ) : null}
        </>
      )}
    </Pressable>
  );
}

/**
 * What a client reads beside an option: the API's `clientPriceModifierMinor`
 * (already GRIDGO's, sign kept), else the shop's modifier marked up once.
 * Display only — the amount due is quoted, never summed from these.
 */
export function optionClientDeltaMinor(
  option: Pick<CatalogOption, "priceModifierMinor" | "clientPriceModifierMinor">,
  serviceFeeRateBps: number | null,
): number | null {
  if (Number.isSafeInteger(option.clientPriceModifierMinor)) {
    return option.clientPriceModifierMinor as number;
  }
  return serviceFeeRateBps == null
    ? null
    : clientModifierMinor(option.priceModifierMinor, serviceFeeRateBps);
}

/**
 * A shop's modifier as GRIDGO charges it. The sign survives: a discount the
 * shop gives is a discount at GRIDGO's rate too.
 */
export function clientModifierMinor(priceModifierMinor: number, serviceFeeRateBps: number): number {
  const magnitude = clientAmountMinor(Math.abs(priceModifierMinor), serviceFeeRateBps);
  return priceModifierMinor < 0 ? -magnitude : magnitude;
}

/** "+₱12.00" or "Included". Never "+₱0.00". */
export function modifierLine(priceModifierMinor: number, priceUnit?: string): string {
  if (priceModifierMinor === 0) return "Included";
  const sign = priceModifierMinor > 0 ? "+" : "−";
  return `${sign}${formatPhp(Math.abs(priceModifierMinor))}${priceUnit ? ` ${priceUnit}` : ""}`;
}

function modifierSpoken(priceModifierMinor: number, priceUnit?: string): string {
  if (priceModifierMinor === 0) return "No extra charge";
  const amount = `${formatPhp(Math.abs(priceModifierMinor))}${priceUnit ? ` ${priceUnit}` : ""}`;
  return priceModifierMinor > 0 ? `Adds ${amount}` : `Takes off ${amount}`;
}
