import { useState } from "react";
import { Minus, Plus } from "lucide-react-native";
import { Pressable, Text, TextInput, View, useWindowDimensions } from "react-native";
import { useThemeColors } from "@/hooks/useTheme";
import { choiceGroups, minimumQuantity, quantityUnit, selectOption } from "@/lib/serviceOptions";
import type { Job } from "@/lib/serviceOrder";
import { pinPesos } from "@/lib/printerMap";
import { type FinishingPrice, fileSize, sizeChanges, sizeLabel, type Size } from "@/lib/oneOrder";

export type Editor = { job: Job; change: (next: Job) => void };

export function Label({ children }: { children: string }) {
  return <Text className="text-caption font-bold uppercase tracking-widest text-text-secondary">{children}</Text>;
}

type Choice = { id: string; label: string; detail?: string; selected: boolean };
export function Choices({ options, choose, segmented = false }: {
  options: Choice[]; choose: (id: string) => void; segmented?: boolean;
}) {
  const c = useThemeColors();
  const { fontScale } = useWindowDimensions();
  return (
    <View className={segmented ? "flex-row flex-wrap rounded-pill bg-surface-variant p-1" : "flex-row flex-wrap gap-2"}>
      {options.map(o => (
        <Pressable key={o.id} accessibilityRole="radio" accessibilityState={{ selected: o.selected }}
          onPress={() => choose(o.id)}
          className={segmented ? "min-h-11 grow items-center justify-center rounded-pill px-1 py-2" :
            "min-h-14 grow items-center justify-center rounded-card border border-outline px-1 py-2"}
          style={{ flexBasis: Math.max(64, Math.min(150, o.label.length * 6)) * fontScale,
            backgroundColor: o.selected ? c.textPrimary : segmented ? c.surfaceVariant : c.surface }}>
          <Text className="text-center text-body font-bold" style={{ color: o.selected ? c.canvas : c.textPrimary }}>{o.label}</Text>
          {!!o.detail && <Text className="text-center text-caption" style={{ color: o.selected ? c.canvas : c.textSecondary }}>{o.detail}</Text>}
        </Pressable>
      ))}
    </View>
  );
}

function Counter({ label, value, unit, update, min = 0, step = 1, dimension = false }: {
  label: string; value: number; unit: string; update: (value: number) => void; min?: number; step?: number; dimension?: boolean;
}) {
  const c = useThemeColors();
  const [typed, setTyped] = useState<string | null>(null);
  const { fontScale } = useWindowDimensions();
  const shown = typed ?? (value ? String(dimension ? value / 1000 : value) : "");
  return (
    <View style={{ minWidth: dimension ? 150 * fontScale : undefined }} className="min-h-12 grow flex-row items-center justify-between rounded-pill border border-outline bg-surface">
      <Pressable accessibilityRole="button" accessibilityLabel={"Decrease " + label} disabled={value <= min}
        className="min-h-12 min-w-11 items-center justify-center" onPress={() => update(Math.max(min, value - step))}>
        <Minus size={16} color={value <= min ? c.textMuted : c.textPrimary} />
      </Pressable>
      <View className="flex-row items-center gap-1">
        {dimension && <Text className="text-body font-bold text-text-primary">{label[0]}</Text>}
        <TextInput accessibilityLabel={label} selectTextOnFocus keyboardType={dimension ? "decimal-pad" : "number-pad"}
          style={{ width: (Math.max(1, shown.length) * 11 + 8) * fontScale, textAlign: "center" }} className="min-h-12 min-w-6 text-body font-bold text-text-primary" maxLength={9}
          value={shown}
          onBlur={() => setTyped(null)}
          onChangeText={text => {
            if (dimension && /^\d*(\.\d{0,3})?$/.test(text)) {
              setTyped(text);
              update(Math.round(Number(text || 0) * 1000));
            }
            if (!dimension && /^\d*$/.test(text)) update(Number(text));
          }} />
        <Text className="text-body text-text-primary">{unit}</Text>
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel={"Increase " + label}
        className="min-h-12 min-w-11 items-center justify-center" onPress={() => update(value + step)}>
        <Plus size={16} color={c.textPrimary} />
      </Pressable>
    </View>
  );
}

function Dimensions({ job, change }: Editor) {
  const unit = job.service.measureUnit;
  if (!unit) return null;
  const size = job.measurement ?? { width: 0, height: 0 };
  const set = (measurement: Size) => change({ ...job, measurement });
  const choices = job.service.serviceId.startsWith("listing_tarpaulin") ? [[2,3],[4,6],[6,8],[8,10]] : [[1,2],[2,3],[3,4]];
  const changes = sizeChanges(job);
  const detected = job.files.map(({ file }) => fileSize(file, unit));
  return (
    <View className="gap-2">
      <Label>{unit === "ft" ? "Size (feet)" : "Size (" + unit + ")"}</Label>
      {unit === "ft" && <Choices options={choices.map(([w,h]) => ({
        id: String(w), label: w + "×" + h, detail: detected.some(d => d?.width === w * 1000 && d.height === h * 1000) ? "your file" : w * h + " sq ft",
        selected: size.width === w * 1000 && size.height === h * 1000,
      }))} choose={id => {
        const [w,h] = choices.find(([w]) => String(w) === id)!;
        set({ width: w * 1000, height: h * 1000 });
      }} />}
      <View className="flex-row flex-wrap gap-2">
        {(["width","height"] as const).map(axis => (
          <Counter key={axis} label={axis === "width" ? "Width" : "Height"} unit={unit} value={size[axis]}
            dimension step={1000} update={value => set({ ...size, [axis]: value })} />
        ))}
      </View>
      {changes.map(({ file, from, to, warning, kept }) => {
        const factor = 85 / Math.max(from.width, from.height, to.width, to.height);
        return (
          <View key={file.fileId} className="gap-2">
            <View className="flex-row items-end justify-center gap-4 rounded-card bg-surface p-3">
              {[from, to].map((s,i) => (
                <View key={i} className="shrink items-center gap-1">
                  <View className={i ? "bg-error opacity-60" : "border-2 border-dashed border-text-muted"}
                    style={{ width: s.width * factor, height: s.height * factor }} />
                  <Text className="text-caption text-text-secondary">{i ? "Print " : "Your file "}{sizeLabel(s, unit)}</Text>
                </View>
              ))}
            </View>
            <View className="gap-2 rounded-card border border-error bg-error/10 p-3">
              <Text accessibilityRole="alert" className="text-body font-bold text-text-primary">
                {kept ? "Keeping " + sizeLabel(to, unit) : "Size doesn't match your file"}
              </Text>
              <Text className="text-caption text-text-primary">
                {job.files.length > 1 ? file.originalFilename : "Your file"} is {sizeLabel(from, unit)}. Printing it at {sizeLabel(to, unit)} {warning}
              </Text>
              <View className="flex-row flex-wrap gap-2">
                <Pressable accessibilityRole="button" className="min-h-11 grow items-center justify-center rounded-pill bg-text-primary px-2"
                  onPress={() => set(from)}>
                  <Text className="text-body font-bold text-canvas">Use {sizeLabel(from, unit)}</Text>
                </Pressable>
                {!kept && <Pressable accessibilityRole="button" className="min-h-11 grow items-center justify-center rounded-pill border border-error px-2"
                  onPress={() => change({ ...job, sizeOverrideFileIds: [...(job.sizeOverrideFileIds ?? []), file.fileId] })}>
                  <Text className="text-body font-bold text-text-primary">Keep {sizeLabel(to, unit)}</Text>
                </Pressable>}
              </View>
            </View>
          </View>
        );
      })}
    </View>
  );
}

export function Controls({ job, change, prices }: Editor & { prices?: FinishingPrice[] | null }) {
  const { service, quantity } = job;
  const min = minimumQuantity(job);
  const apparel = service.serviceId === "ap_shirts";
  const tiers = service.serviceId === "ap_business_cards" ? [100,250,500] :
    ["ap_flyers","ap_brochures"].includes(service.serviceId) ? [50,100,250,500] : [];
  const amounts = tiers.filter(n => n >= min && n % service.quantityStep === 0);
  return (
    <>
      <Dimensions job={job} change={change} />
      {choiceGroups(job).map((group,i) => {
        const optional = service.controls.find(c => c.key === group.key)?.optional;
        const priced = group.options.map(option => {
          const amount = prices?.find(p => p.controlKey === group.key && p.optionId === option.id)?.fromMinor;
          return amount != null && Number.isSafeInteger(amount) && amount >= 0 ? { ...option, detail: "from +" + pinPesos(amount) } : option;
        });
        const options = optional ? [{ id: "", label: "None", selected: !job.specs[group.key] }, ...priced] : priced;
        return (
          <View key={group.key + i} className="gap-2">
            <Label>{group.label}</Label>
            <Choices options={options} segmented={options.length <= 3 && !options.some(o => o.detail) && !/finish|add-on|product|type|shape|garment|stock/i.test(group.label)}
              choose={id => {
                const next = selectOption(job, group.key, id);
                if (!id) delete next.specs[group.key];
                change(next);
              }} />
          </View>
        );
      })}
      <View className="gap-2">
        <Label>{apparel ? "Sizes and quantity" : "Quantity"}</Label>
        {!!amounts.length && <Choices options={amounts.map(n => ({ id: String(n), label: String(n), selected: quantity === n }))}
          choose={id => change({ ...job, quantity: Number(id) })} />}
        <View className="flex-row flex-wrap gap-2">
          {apparel ? ["S","M","L","XL"].map(size =>
            <Counter key={size} label={"Size " + size} value={job.sizeCounts?.[size] ?? 0} unit={size}
              update={n => {
                const sizeCounts = { ...job.sizeCounts, [size]: n };
                change({ ...job, sizeCounts, quantity: Object.values(sizeCounts).reduce((sum, count) => sum + count, 0) });
              }} />) :
            <Counter label="Quantity" min={min} step={service.quantityStep} value={quantity} unit={quantityUnit(service, quantity)}
              update={n => change({ ...job, quantity: n })} />}
        </View>
        {(min > 1 || service.quantityStep > 1) && <Text className="text-caption text-text-secondary">Minimum {min} · increments of {service.quantityStep}</Text>}
      </View>
    </>
  );
}
