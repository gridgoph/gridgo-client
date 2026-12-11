import { useState } from "react";
import { Pressable, ScrollView, Switch, Text, TextInput, View } from "react-native";

import { A3PaperAsk } from "@/components/express/A3PaperAsk";
import { Overline, Segmented } from "@/components/express/PreviewParts";
import { claimSlip, fileViewer } from "@/constants/theme";
import { useThemeColors } from "@/hooks/useTheme";
import type { StoredFile } from "@/lib/api";
import { filePageCount, needsA3Choice, paperLabel, type ExpressPrint } from "@/lib/express";
import {
  COLOUR_MODE_OPTIONS,
  lightLimitPercent,
  normalColourPages,
  parsePageList,
  tierCounts,
  tierTag,
  togglePage,
  type PageTier,
  type PageView,
} from "@/lib/expressPreview";
import { pinPesos } from "@/lib/printerMap";
import { useExpress, type FromPrice } from "@/store/express";

const COLUMNS = 6;
const GAP = 8;

/** A page drawn small: lines of type, a blue heading for light colour, a picture for full. */
function PageThumb({ tier, width, ring }: { tier: PageTier; width: number; ring: "none" | "info" | "yellow" }) {
  const colors = useThemeColors();
  const height = Math.round(width * 1.3);
  const border = ring === "info" ? colors.info : ring === "yellow" ? colors.actionYellow : undefined;
  return (
    <View
      className="overflow-hidden rounded-sm bg-slip-paper"
      style={{ width, height, borderWidth: ring === "none" ? 1 : 2.5, borderColor: border ?? fileViewer.inkMuted, padding: 6, gap: 3 }}
    >
      {tier === "light" ? <View style={{ height: 4, width: "45%", backgroundColor: fileViewer.blueInk, borderRadius: 1 }} /> : null}
      {tier === "full" ? (
        <View style={{ height: height * 0.32, flexDirection: "row", borderRadius: 2, overflow: "hidden" }}>
          <View style={{ flex: 1, backgroundColor: colors.actionYellow }} />
          <View style={{ flex: 1, backgroundColor: colors.warning }} />
          <View style={{ flex: 1, backgroundColor: colors.info }} />
        </View>
      ) : null}
      {[0.9, 0.75, 0.85, 0.6].map((share, index) => (
        <View key={index} style={{ height: 2, width: `${share * 100}%`, backgroundColor: fileViewer.inkMuted, opacity: 0.55 }} />
      ))}
    </View>
  );
}

/** CLR | B&W under a page in Choose, as wide as the page above it. */
function PageSwitch({ page, colour, width, onChange }: { page: number; colour: boolean; width: number; onChange: (colour: boolean) => void }) {
  return (
    <View className="flex-row overflow-hidden rounded-pill bg-surface-variant" style={{ width }} accessibilityRole="radiogroup" accessibilityLabel={`Page ${page}`}>
      {[
        { value: true, label: "CLR", spoken: "colour" },
        { value: false, label: "B&W", spoken: "black and white" },
      ].map((option) => {
        const selected = option.value === colour;
        return (
          <Pressable
            key={option.label}
            onPress={() => onChange(option.value)}
            accessibilityRole="radio"
            accessibilityState={{ selected }}
            accessibilityLabel={`Page ${page} in ${option.spoken}`}
            hitSlop={{ top: 10, bottom: 10 }}
            className={
              selected
                ? option.value
                  ? "flex-1 items-center rounded-pill bg-action-yellow py-0.5"
                  : "flex-1 items-center rounded-pill bg-accent py-0.5"
                : "flex-1 items-center py-0.5"
            }
          >
            <Text
              className={
                selected ? (option.value ? "font-bold text-action-yellow-on" : "font-bold text-accent-on") : "text-text-muted"
              }
              style={{ fontSize: 10, lineHeight: 14 }}
              numberOfLines={1}
            >
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function tagClass(tier: PageTier): string {
  return tier === "light" ? "text-caption font-medium text-info" : tier === "full" ? "text-caption font-bold text-brand" : "text-caption text-text-muted";
}

function CountBox({ value, label, detail, ring }: { value: number; label: string; detail?: string; ring?: "info" | "yellow" }) {
  return (
    <View
      className={
        ring === "info"
          ? "flex-1 items-center rounded-card border-2 border-info bg-surface py-2"
          : ring === "yellow"
            ? "flex-1 items-center rounded-card border-2 border-action-yellow bg-surface py-2"
            : "flex-1 items-center rounded-card bg-surface py-2"
      }
      accessible
      accessibilityLabel={`${value} ${label}${detail ? `, ${detail}` : ""}`}
    >
      <Text className="text-h3 font-bold text-text-primary">{value}</Text>
      <Text className="text-caption text-text-secondary">{label}</Text>
      {detail ? <Text className="text-caption text-text-secondary">{detail}</Text> : null}
    </View>
  );
}

/** The price once it is known; null while it loads or when no shop priced it, so no line ever reads "…" (UX review C-03). */
export function priceWords(price: FromPrice | undefined): string | null {
  if (!price || price.status === "loading" || price.status === "error" || price.minor == null) return null;
  return pinPesos(price.minor);
}

/**
 * Colour on every page (CEB14BA0 screens 4.5 and 4.6). Auto and All B&W show
 * what GRIDGO measured with the B&W switch; Choose gives every page its own
 * CLR | B&W and a box to type the colour pages.
 */
export function ColourPages({
  file,
  print,
  views,
  lightMaxBps,
  allBwPrice,
  a3Prices = null,
  width,
  onOpenPage,
}: {
  file: StoredFile;
  print: ExpressPrint;
  views: PageView[] | null;
  lightMaxBps: number;
  allBwPrice: FromPrice | undefined;
  a3Prices?: { a3: FromPrice | undefined; a4: FromPrice | undefined } | null;
  /** The content width, so six pages fill a row. */
  width: number;
  onOpenPage: (page: number) => void;
}) {
  const colors = useThemeColors();
  const offersA3 = useExpress((state) => !state.group && !state.sample && state.whoPrints !== "off");
  const [typed, setTyped] = useState<string | null>(null);
  const total = filePageCount(file) ?? 1;
  const change = (next: Partial<ExpressPrint>) => useExpress.getState().changePrint(file.fileId, next);
  const choose = print.colourMode === "choose";
  const askA3 = needsA3Choice(file, print, offersA3);
  const thumb = Math.floor((width - GAP * (COLUMNS - 1)) / COLUMNS);
  const counts = views ? tierCounts(views) : null;
  const measured = views ? tierCounts(views.map((view) => ({ tier: view.measured }))) : null;
  const typedError = typed != null && parsePageList(typed, total) == null ? `Use page numbers from 1 to ${total}, e.g. 8, 12.` : null;
  const bwPrice = priceWords(allBwPrice);
  const fileLine = [
    `${total} ${total === 1 ? "page" : "pages"}`,
    askA3 ? null : paperLabel(print.paper),
    print.sides === "one" ? "one side" : "two sides",
    `${print.copies} ${print.copies === 1 ? "copy" : "copies"}`,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <View className="gap-2.5">
      <View className="flex-row items-center gap-3">
        <View className="min-w-0 flex-1">
          <Text className="text-h3 font-bold text-text-primary" numberOfLines={1}>
            {file.originalFilename}
          </Text>
          <Text className="text-body text-text-secondary" numberOfLines={1}>
            {fileLine}
          </Text>
        </View>
        <Pressable
          onPress={() => useExpress.getState().setPreviewView("settings")}
          accessibilityRole="button"
          accessibilityLabel="Settings: paper, sides, orientation and layout"
          className="min-h-11 justify-center rounded-pill border border-outline px-4"
        >
          <Text className="text-body-lg font-medium text-text-primary">Settings</Text>
        </Pressable>
      </View>

      {askA3 ? (
        <View className="rounded-card bg-surface-variant p-3">
          <A3PaperAsk file={file} print={print} a3Price={a3Prices?.a3} a4Price={a3Prices?.a4} surface="variant" />
        </View>
      ) : null}

      {choose ? (
        <View className="gap-1.5">
          <Overline>Colour</Overline>
          <Segmented
            label="Colour"
            options={COLOUR_MODE_OPTIONS}
            value={print.colourMode}
            onChange={(colourMode) => {
              setTyped(null);
              change({ colourMode });
            }}
          />
          <Text className="text-body text-text-secondary">Tap CLR or B&W under any page. Colour pages are priced by how much colour they have.</Text>
        </View>
      ) : null}

      {views ? (
        <ScrollView
          style={{ maxHeight: choose ? (thumb * 1.3 + 50) * 2 + GAP : (thumb * 1.3 + 22) * 2 + GAP * 2 }}
          nestedScrollEnabled
          showsVerticalScrollIndicator={views.length > COLUMNS * 2}
        >
          <View className="flex-row flex-wrap" style={{ gap: GAP }}>
            {views.map((view) => {
              const ring = choose ? (view.chosen && view.tier !== "bw" ? "yellow" : "none") : view.tier === "light" ? "info" : view.tier === "full" ? "yellow" : "none";
              return (
                <View key={view.page} className="items-center gap-1" style={{ width: thumb }}>
                  <Pressable onPress={() => onOpenPage(view.page)} accessibilityRole="button" accessibilityLabel={`Page ${view.page}, ${tierTag(view.tier)}. Open full screen`}>
                    <PageThumb tier={choose && !view.chosen ? "bw" : view.measured} width={thumb} ring={ring} />
                  </Pressable>
                  {askA3 ? (
        <View className="rounded-card bg-surface-variant p-3">
          <A3PaperAsk file={file} print={print} a3Price={a3Prices?.a3} a4Price={a3Prices?.a4} surface="variant" />
        </View>
      ) : null}

      {choose ? (
                    <>
                      {/* The tag may use the gap beside its page, so "12 · you set" stays whole on a 360 phone. */}
                      <Text
                        className="text-center text-caption text-text-secondary"
                        style={view.youSet ? { fontSize: 10, width: thumb + GAP, marginHorizontal: -GAP / 2 } : undefined}
                        numberOfLines={1}
                      >
                        {view.youSet ? `${view.page} · you set` : `${view.page}`}
                      </Text>
                      <PageSwitch
                        page={view.page}
                        width={thumb}
                        colour={view.chosen}
                        onChange={(colour) => {
                          setTyped(null);
                          change({ colourPages: togglePage(print.colourPages, view.page, total, colour) });
                        }}
                      />
                    </>
                  ) : (
                    <Text className={tagClass(view.tier)} numberOfLines={1}>
                      {view.page} · {tierTag(view.tier)}
                    </Text>
                  )}
                </View>
              );
            })}
          </View>
        </ScrollView>
      ) : (
        <View className="items-center justify-center rounded-card bg-surface-variant px-4 py-8" accessibilityLiveRegion="polite">
          <Text className="text-body text-text-secondary">
            Checking colour on {total} {total === 1 ? "page" : "pages"}…
          </Text>
        </View>
      )}

      {askA3 ? (
        <View className="rounded-card bg-surface-variant p-3">
          <A3PaperAsk file={file} print={print} a3Price={a3Prices?.a3} a4Price={a3Prices?.a4} surface="variant" />
        </View>
      ) : null}

      {choose ? (
        <>
          <View className="flex-row items-center gap-3 rounded-card bg-surface-variant px-3 py-2">
            <Text className="text-body-lg text-text-secondary">Colour pages</Text>
            <TextInput
              value={typed ?? print.colourPages}
              onChangeText={(text) => {
                setTyped(text);
                if (parsePageList(text, total) != null) change({ colourPages: normalColourPages(text) });
              }}
              onBlur={() => setTyped(null)}
              placeholder="None"
              placeholderTextColor={colors.textMuted}
              accessibilityLabel="Colour pages, or type page numbers"
              keyboardType="numbers-and-punctuation"
              className="min-h-11 min-w-0 flex-1 rounded-field border border-outline bg-canvas text-body-lg font-bold text-text-primary"
              style={{ paddingStart: 12, paddingEnd: 12, includeFontPadding: false }}
            />
            <Text className="w-24 text-caption text-text-secondary">or type page numbers</Text>
          </View>
          {typedError ? (
            <Text className="text-caption text-error" accessibilityRole="alert">
              {typedError}
            </Text>
          ) : null}
          <View className="flex-row rounded-card bg-surface-variant px-2 py-2">
            {(["bw", "light", "full"] as PageTier[]).map((tier) => (
              <View key={tier} className="flex-1 items-center" accessible accessibilityLabel={`${counts?.[tier] ?? 0} ${tier === "bw" ? "B&W" : tier === "light" ? "Light colour" : "Full colour"}`}>
                <Text className="text-h3 font-bold text-text-primary">{counts?.[tier] ?? "–"}</Text>
                <Text className="text-body text-text-secondary">{tier === "bw" ? "B&W" : tier === "light" ? "Light colour" : "Full colour"}</Text>
              </View>
            ))}
          </View>
        </>
      ) : (
        <>
          {/* The counts are a result: drawn only once the check has one, never "checked · 0 · 0 · 0" while it runs (UX review C-02). */}
          {measured ? (
            <View className="gap-2 rounded-card bg-surface-variant p-3">
              <Text className="text-body-lg font-bold text-text-primary">GRIDGO checked the colour on every page</Text>
              <View className="flex-row gap-2">
                <CountBox value={measured.bw} label="B&W" />
                <CountBox value={measured.light} label="Light colour" detail={`up to ${lightLimitPercent(lightMaxBps)}`} ring="info" />
                <CountBox value={measured.full} label="Full colour" detail={`over ${lightLimitPercent(lightMaxBps)}`} ring="yellow" />
              </View>
              <Text className="text-body text-text-secondary">
                Each page is priced by its own colour. Only strong colour counts. Greys and light shades print as B&W.
              </Text>
            </View>
          ) : null}
          <View className="flex-row items-center gap-3 rounded-card border border-outline px-3 py-2">
            <View className="min-w-0 flex-1">
              <Text className="text-body-lg font-medium text-text-primary">Print everything in B&W</Text>
              <Text className="text-body text-text-secondary">{bwPrice ? `Cheapest · from ${bwPrice} nearby` : "Cheapest"}</Text>
            </View>
            <Switch
              value={print.colourMode === "all_bw"}
              onValueChange={(on) => change({ colourMode: on ? "all_bw" : "auto" })}
              accessibilityLabel="Print everything in B&W"
              trackColor={{ false: colors.textMuted, true: colors.accent }}
              thumbColor={claimSlip.paper}
            />
          </View>
        </>
      )}
    </View>
  );
}
