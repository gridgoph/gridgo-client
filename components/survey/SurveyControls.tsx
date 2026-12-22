import { Check, ChevronDown } from "lucide-react-native";
import { useState, type ReactNode } from "react";
import { Text, View, useWindowDimensions } from "react-native";
import { Pressable } from "@/components/Pressable";

import { useFontScale } from "@/hooks/useFontScale";
import { useThemeColors } from "@/hooks/useTheme";
import { PRICE_FEELINGS, priceFeelingLabel, rewardMeterLine, SURVEY_REQUIRED, tagLabel } from "@/lib/survey";

/** An optional group keeps its answers in the draft when it is folded. */
export function SurveyExtra({ label, count, children }: { label: string; count: number; children: ReactNode }) {
  const [open, setOpen] = useState(count > 0);
  const colors = useThemeColors();
  const name = count > 0 ? `${label} (${count})` : label;
  return (
    <View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={name}
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen((value) => !value)}
        className="gg-touch flex-row items-center gap-2 py-1 active:opacity-60"
      >
        <Text className="min-w-0 flex-1 text-body font-medium text-text-primary">{name}</Text>
        <View style={open ? { transform: [{ rotate: "180deg" }] } : undefined}>
          <ChevronDown size={20} color={colors.textSecondary} aria-hidden />
        </View>
      </Pressable>
      {open ? children : null}
    </View>
  );
}

/* --------------------------------------------------------------------------
   Question number
   -------------------------------------------------------------------------- */

/**
 * The counted questions are numbered because they are a sequence of three,
 * the same three the reward meter counts. Answered, the numeral becomes a
 * tick, so a glance down the page says what is left.
 */
export function QuestionMark({ number, answered }: { number: number; answered: boolean }) {
  const colors = useThemeColors();
  return (
    <View
      aria-hidden
      className={
        answered
          ? "min-h-7 min-w-7 items-center justify-center rounded-pill px-1 bg-accent"
          : "min-h-7 min-w-7 items-center justify-center rounded-pill px-1 border border-outline"
      }
    >
      {answered ? (
        <Check size={16} color={colors.accentOn} strokeWidth={2.5} />
      ) : (
        <Text className="text-caption font-bold text-text-secondary">{number}</Text>
      )}
    </View>
  );
}

/* --------------------------------------------------------------------------
   Tags
   -------------------------------------------------------------------------- */

/** Any number of tags, each a toggle that says it is on with a tick as well as a fill. */
export function TagPicker({
  tags,
  selected,
  onToggle,
  group,
  labelFor = tagLabel,
}: {
  tags: readonly string[];
  selected: readonly string[];
  onToggle: (code: string) => void;
  /** What the tags describe, for each toggle's accessible name. */
  group: string;
  /** A tag's words, when they are not the shared survey tags'. */
  labelFor?: (code: string) => string;
}) {
  const colors = useThemeColors();
  return (
    <View className="flex-row flex-wrap gap-2">
      {tags.map((code) => {
        const on = selected.includes(code);
        const label = labelFor(code);
        return (
          <Pressable
            key={code}
            onPress={() => onToggle(code)}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: on }}
            accessibilityLabel={`${group}: ${label}`}
            className={
              on
                ? "gg-chip gg-touch max-w-full justify-center border-accent bg-accent"
                : "gg-chip gg-touch max-w-full justify-center bg-surface"
            }
            style={({ pressed }) => (pressed ? { opacity: 0.8 } : undefined)}
          >
            {on ? <Check size={14} color={colors.accentOn} strokeWidth={2.5} aria-hidden /> : null}
            <Text className={on ? "shrink text-center text-body text-accent-on" : "shrink text-center text-body text-text-secondary"}>{label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/* --------------------------------------------------------------------------
   One choice
   -------------------------------------------------------------------------- */

/**
 * One answer from a short list. `row` sets the answers side by side in equal
 * cells (Yes / Maybe / No); `wrap` lets longer answers flow like the tags.
 * Optional questions allow a tap on the chosen answer to clear it.
 */
export function ChoicePicker({
  choices,
  value,
  onChange,
  group,
  labelFor,
  layout = "wrap",
}: {
  choices: readonly string[];
  value: string | null;
  onChange: (code: string) => void;
  /** The question, for each answer's accessible name. */
  group: string;
  labelFor: (code: string) => string;
  layout?: "wrap" | "row";
}) {
  const colors = useThemeColors();
  const { width } = useWindowDimensions();
  const scale = useFontScale();
  const row = layout === "row" && width - 84 > choices.length * 76 * scale;
  return (
    <View className={row ? "flex-row gap-2" : "flex-row flex-wrap gap-2"} accessibilityRole="radiogroup">
      {choices.map((code) => {
        const on = code === value;
        const label = labelFor(code);
        const shape =
          row
            ? "min-h-11 flex-1 flex-row items-center justify-center gap-1.5 rounded-field border"
            : "gg-chip gg-touch max-w-full justify-center";
        return (
          <Pressable
            key={code}
            onPress={() => onChange(code)}
            accessibilityRole="radio"
            accessibilityState={{ checked: on }}
            accessibilityLabel={`${group} ${label}`}
            className={on ? `${shape} border-accent bg-accent` : `${shape} border-outline bg-surface`}
            style={({ pressed }) => (pressed ? { opacity: 0.8 } : undefined)}
          >
            {on ? <Check size={14} color={colors.accentOn} strokeWidth={2.5} aria-hidden /> : null}
            <Text className={on ? "shrink text-center text-body text-accent-on" : "shrink text-center text-body text-text-secondary"}>{label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/* --------------------------------------------------------------------------
   Price feeling
   -------------------------------------------------------------------------- */

/** Show all five meanings before a tap. The API still receives the 1-based score. */
export function PriceScale({ value, onChange }: { value: number; onChange: (value: number) => void }) {
  return (
    <ChoicePicker
      group="Price felt"
      choices={PRICE_FEELINGS}
      value={priceFeelingLabel(value)}
      labelFor={(label) => label}
      onChange={(label) => onChange(PRICE_FEELINGS.findIndex((item) => item === label) + 1)}
    />
  );
}

/** Reserve enough room for the double-digit score and for a full tap target at each text size. */
export function RecommendScale({ value, onChange }: { value: number | null; onChange: (value: number) => void }) {
  const { width } = useWindowDimensions();
  const scale = useFontScale();
  const columns = Math.max(2, Math.min(6, Math.floor((width - 64) / Math.max(52, 24 * scale + 18))));
  const rows = Math.ceil(11 / columns);
  return (
    <View className="gap-2">
      <View className="gap-2" accessibilityRole="radiogroup" accessibilityLabel="Recommend GRIDGO">
        {Array.from({ length: rows }, (_, row) => (
          <View key={row} className="flex-row gap-2">
            {Array.from({ length: columns }, (_, index) => {
              const score = row * columns + index;
              if (score > 10) return <View key={score} className="flex-1" aria-hidden />;
              const on = score === value;
              return (
                <Pressable
                  key={score}
                  onPress={() => onChange(score)}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: on }}
                  accessibilityLabel={`Recommend: ${score} out of 10`}
                  className={on
                    ? "min-h-11 flex-1 items-center justify-center rounded-field border border-accent bg-accent"
                    : "min-h-11 flex-1 items-center justify-center rounded-field border border-outline bg-surface"}
                  style={({ pressed }) => (pressed ? { opacity: 0.7 } : undefined)}
                >
                  <Text
                    className={on ? "text-button text-accent-on" : "text-button text-text-secondary"}
                    style={{ fontVariant: ["tabular-nums"] }}
                  >
                    {score}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        ))}
      </View>
      <View className="flex-row justify-between gap-3" aria-hidden>
        <Text className="flex-1 text-caption text-text-secondary">0 · Unlikely</Text>
        <Text className="flex-1 text-right text-caption text-text-secondary">10 · Very likely</Text>
      </View>
    </View>
  );
}

/* --------------------------------------------------------------------------
   Reward meter
   -------------------------------------------------------------------------- */

/**
 * Three bars for the three counted questions, filling as they are answered.
 * Keep the reward conditions by the survey title so the footer fits with the keyboard up.
 */
export function RewardMeter({ answered }: { answered: number }) {
  const line = rewardMeterLine(answered);
  return (
    <View className="flex-row items-center gap-3" accessible accessibilityRole="progressbar" accessibilityLabel={line}
      accessibilityValue={{ min: 0, max: SURVEY_REQUIRED, now: answered }}>
      <View className="flex-1 flex-row gap-1.5" aria-hidden>
        {Array.from({ length: SURVEY_REQUIRED }, (_, index) => (
          <View
            key={index}
            className={index < answered ? "h-1.5 flex-1 rounded-pill bg-accent" : "h-1.5 flex-1 rounded-pill bg-outline"}
          />
        ))}
      </View>
      <Text className="text-caption text-text-secondary">{line}</Text>
    </View>
  );
}
