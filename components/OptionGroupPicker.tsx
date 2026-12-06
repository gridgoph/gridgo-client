import { SecondaryButton } from "@/components/SecondaryButton";
import { Check } from "lucide-react-native";
import { Pressable, Text, View } from "react-native";

import { useThemeColors } from "@/hooks/useTheme";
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
  const heading =
    step != null ? `STEP ${step} · ${group.name.toUpperCase()}` : group.name.toUpperCase();

  return (
    <View className="gap-3">
      <View className="flex-row items-center justify-between gap-3">
        <Text className="min-w-0 flex-1 text-overline text-text-muted">{heading}</Text>
        <View className="rounded-pill border border-outline px-2 py-0.5">
          <Text className="text-caption text-text-secondary">
            {group.required ? "Pick 1" : "Optional"}
          </Text>
        </View>
      </View>

      {group.helpText ? (
        <Text className="text-caption text-text-muted">{group.helpText}</Text>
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
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole={required ? "radio" : "checkbox"}
      accessibilityState={{ checked: selected }}
      // React Native Web drops accessibilityState.checked: without this the
      // web build's radios never said which one was chosen.
      aria-checked={selected}
      accessibilityLabel={`${option.label}, ${groupName}`}
      accessibilityHint={delta == null ? undefined : modifierSpoken(delta, priceUnit)}
      className={
        first
          ? "gg-touch flex-row items-center gap-3 px-4 py-3"
          : "gg-touch flex-row items-center gap-3 border-t border-outline-subtle px-4 py-3"
      }
    >
      {({ pressed }) => (
        <>
          <Marker required={required} selected={selected} />
          <Text className="min-w-0 flex-1 text-body text-text-primary">{option.label}</Text>
          {delta == null ? null : (
            <Text
              className={
                delta > 0 ? "text-body text-text-primary" : "text-caption text-text-muted"
              }
            >
              {modifierLine(delta, priceUnit)}
            </Text>
          )}
          {pressed ? (
            <View pointerEvents="none" className="gg-pressed absolute inset-0" />
          ) : null}
        </>
      )}
    </Pressable>
  );
}

/**
 * The control beside a choice.
 *
 * A circle where the client must answer and a square where they may skip — the
 * two shapes every order sheet on a phone already uses. Selection is a filled
 * accent mark, never colour on its own: this reads correctly in grayscale, and
 * the row also carries its own accessibility state.
 */
function Marker({ required, selected }: { required: boolean; selected: boolean }) {
  const colors = useThemeColors();
  const shape = required ? "rounded-pill" : "rounded-sm";

  if (!selected) {
    return (
      <View
        className={`h-[18px] w-[18px] border border-outline ${shape}`}
        aria-hidden
      />
    );
  }

  return (
    <View
      className={`h-[18px] w-[18px] items-center justify-center border border-accent bg-accent ${shape}`}
      aria-hidden
    >
      <Check size={12} color={colors.accentOn} strokeWidth={3} />
    </View>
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
