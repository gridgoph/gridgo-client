import { ChevronLeft, ChevronRight } from "lucide-react-native";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { useThemeColors } from "@/hooks/useTheme";
import { fortnight, selectable, type Calendar, type Timing } from "@/lib/oneOrder";
import { shortDay } from "@/lib/onePrinter";
import { pinPesos } from "@/lib/printerMap";
import { dateWords } from "@/lib/serviceOrder";
import { Choices } from "./Controls";

export function When({ calendar, timing, choose, fresh }: {
  calendar?: Calendar; /** Undefined until the calendar says whether this can print now. */ timing?: Timing; choose: (value: Timing) => void; fresh: boolean;
}) {
  const c = useThemeColors();
  const [page, go] = useState("");
  const dated = timing?.mode === "dated";
  const selected = dated ? timing.date : "";
  const date = calendar?.days.find(d => d.day === selected);
  // Opens on this week, so rush days before the chosen day are in sight.
  const near = calendar && (!selected || fortnight(calendar, calendar.today).some(d => d.day === selected));
  const days = calendar ? fortnight(calendar, page || (near ? calendar.today : selected)) : [];
  const month = (day: string) => new Date(day).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
  const secured = calendar?.earliestSecuredDay;
  const start = days[0]?.day;
  const end = days[13]?.day;
  const earlier = calendar?.days.filter(d => d.day < start).at(-14) ?? calendar?.days.find(d => d.day < start);
  const later = calendar?.days.find(d => d.day > end);
  return (
    <View className="gap-2">
      <Text className="text-caption font-bold uppercase tracking-widest text-rating-ink">New · When do you need it?</Text>
      <Choices segmented options={[
        { id: "now", label: "Print now", selected: timing?.mode === "now" },
        { id: "dated", label: "Pick a date", selected: dated },
      ]} choose={id => {
        go("");
        choose(id === "now" ? { mode: "now" } : { mode: "dated", date: selected || secured || calendar?.earliestDay || "" });
      }} />
      {dated && calendar && (
        <View className="gap-1 rounded-card border border-outline bg-surface px-2 pb-3">
          <View className="flex-row items-center">
            <Pressable accessibilityRole="button" accessibilityLabel="Previous two weeks" disabled={!earlier}
              className="min-h-11 min-w-11 items-center justify-center" onPress={() => go(earlier!.day)}>
              <ChevronLeft color={earlier ? c.textPrimary : c.textMuted} size={17} />
            </Pressable>
            <View className="flex-1 flex-row flex-wrap items-center justify-between">
              <Text className="text-body font-bold text-text-primary">{month(start)}{month(start) !== month(end) ? " – " + month(end) : ""}</Text>
              {!!secured && <Text className="text-caption text-text-secondary">Earliest secured: {shortDay(secured)}</Text>}
            </View>
            <Pressable accessibilityRole="button" accessibilityLabel="Next two weeks" disabled={!later}
              className="min-h-11 min-w-11 items-center justify-center" onPress={() => go(later!.day)}>
              <ChevronRight color={later ? c.textPrimary : c.textMuted} size={17} />
            </Pressable>
          </View>
          <View className="flex-row">
            {"MTWTFSS".split("").map((d,i) => <Text key={i} className="flex-1 text-center text-caption text-text-secondary">{d}</Text>)}
          </View>
          {[0,7].map(offset => (
            <View key={offset} className="flex-row" >
              {days.slice(offset, offset + 7).map(d => {
                const available = selectable(d) && d.day >= calendar.today;
                const active = available && d.day === selected;
                const rush = d.status === "rush";
                const label = dateWords(d.day) + ", " + d.status.replace("_", " ") + (available ? ", " + pinPesos(d.priceMinor!) : "");
                return (
                  <Pressable key={d.day} accessibilityRole="radio" accessibilityLabel={label} disabled={!available || !fresh}
                    accessibilityState={{ selected: active, disabled: !available || !fresh }}
                    className="min-h-11 flex-1 items-center justify-center" onPress={() => choose({ mode: "dated", date: d.day })}>
                    <View className="min-h-9 w-full max-w-10 items-center justify-center rounded-pill border"
                      style={{ backgroundColor: !available ? c.surfaceVariant : rush ? c.dayRush : active ? c.actionYellow : c.dayOpen,
                        borderColor: active && rush ? c.textPrimary : c.outline }}>
                      <Text className="text-caption font-bold" style={{ color: !available ? c.textMuted : rush ? c.dayOpen : c.actionYellowOn }}>
                        {Number(d.day.slice(-2))}
                      </Text>
                    </View>
                  </Pressable>
                );
              })}
            </View>
          ))}
          <Text className="px-1 text-caption text-text-secondary">Secured: regular price. Red dates are rush.</Text>
          {!calendar.earliestDay && <Text className="text-body text-error">No available dates for these options.</Text>}
          {fresh && selectable(date) && <View className={date.status === "rush" ? "gap-1 rounded-card border border-error bg-error/10 p-3" : "px-1"}>
            <Text accessibilityLiveRegion="polite" className="text-caption font-bold text-text-primary">
              {date.status === "rush" ? "RUSH · " : ""}{pinPesos(date.priceMinor)} · Ready by {dateWords(date.readyBy, true)}
            </Text>
            {date.status === "rush" && <Text className="text-caption text-text-primary">A rush price applies. The shop reviews your order first and may decline. You can also Discuss price with the shop.</Text>}
          </View>}
        </View>
      )}
    </View>
  );
}
