import { Pressable, Text, View } from "react-native";

import type { StoredFile } from "@/lib/api";
import { fileA3Kind, type ExpressPrint } from "@/lib/express";
import { A3_PRINT_LABEL, A4_SHRINK_LABEL, a3ButtonPrice, a3QuestionLine } from "@/lib/expressA3";
import { useExpress, type FromPrice } from "@/store/express";

/**
 * One-line A3 paper question with two side-by-side buttons ("Print on A3" and
 * "Shrink to fit A4"), each showing its near-you price (gridgo-client#601).
 * Neither button is preselected until the client taps one.
 */
export function A3PaperAsk({
  file,
  print,
  a3Price,
  a4Price,
  surface = "card",
}: {
  file: StoredFile;
  print: ExpressPrint;
  a3Price: FromPrice | undefined;
  a4Price: FromPrice | undefined;
  /** "card" sits on bg-surface (Files); "variant" sits on bg-surface-variant (Preview). */
  surface?: "card" | "variant";
}) {
  const hasPlace = useExpress((state) => state.place != null);
  const locating = useExpress((state) => state.locating);
  const previewError = useExpress((state) => state.previewError != null);
  const sample = useExpress((state) => state.sample);
  const canPrice = useExpress((state) => state.printVersion === 2 && state.whoPrints !== "off");
  const kind = fileA3Kind(file.detected);
  if (!kind) return null;

  const context = { hasPlace, locating, previewError, sample, canPrice };
  const options: { choice: "a3" | "a4"; label: string; price: string }[] = [
    { choice: "a3", label: A3_PRINT_LABEL, price: a3ButtonPrice("a3", a3Price, context) },
    { choice: "a4", label: A4_SHRINK_LABEL, price: a3ButtonPrice("a4", a4Price, context) },
  ];
  const idleBg = surface === "variant" ? "bg-canvas" : "bg-surface";

  return (
    <View className="gap-2">
      <Text className="text-body font-medium text-text-primary" numberOfLines={1}>
        {a3QuestionLine(kind)}
      </Text>
      <View className="flex-row gap-2">
        {options.map((option) => {
          const selected = print.a3Choice === option.choice;
          return (
            <Pressable
              key={option.choice}
              onPress={() => useExpress.getState().chooseA3Paper(file.fileId, option.choice)}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              accessibilityLabel={`${option.label}, ${option.price}`}
              className={
                selected
                  ? "min-h-[52px] flex-1 items-center justify-center gap-0.5 rounded-field border border-accent bg-accent px-2 py-2"
                  : `min-h-[52px] flex-1 items-center justify-center gap-0.5 rounded-field border border-outline ${idleBg} px-2 py-2`
              }
            >
              <Text
                className={selected ? "text-button text-accent-on" : "text-button text-text-primary"}
                numberOfLines={1}
              >
                {option.label}
              </Text>
              <Text
                className={selected ? "text-caption text-accent-on" : "text-caption text-text-secondary"}
                numberOfLines={1}
              >
                {option.price}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
