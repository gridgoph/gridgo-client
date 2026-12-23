import { ChevronRight } from "lucide-react-native";
import { ScrollView, Text, View } from "react-native";

import { Pressable } from "@/components/Pressable";
import { PrintSticker } from "@/components/PrintSticker";
import { Sheet } from "@/components/Sheet";
import { useThemeColors } from "@/hooks/useTheme";
import type { Order, ProductionItem } from "@/lib/api";
import { printForFile, productionSpecRows } from "@/lib/productionSpecs";

type Props = {
  order: Order;
  onClose: () => void;
  onChoose: (item: ProductionItem) => void;
};

function describeLine(order: Order, item: ProductionItem, index: number) {
  const print = printForFile(order.expressOrder?.printSettings, item.artworkFileId);
  const rows = productionSpecRows(item, undefined, print);
  const qty = rows[0].value;
  const details = rows.filter((row) => ["Size", "Paper size"].includes(row.label)).map((row) => row.value);
  const pages = item.documentPages;
  if (pages) details.push(pages.range ? `Pages ${pages.range}` : `${pages.total} ${pages.total === 1 ? "page" : "pages"}`);
  if (!print) details.push(...(item.options ?? []).map((option) => option.label).filter(Boolean));
  if (!pages || item.quantity !== 1) details.push(item.pricingUnit === "per_package" && item.packageQty ? qty : `Qty ${qty}`);
  const repeats = order.productionItems?.some((line) => line !== item && line.itemName === item.itemName);
  const name = print ? (print.productType === "plans" ? "Plan" : "Document") : item.itemName;
  const title = print || repeats ? `${name} ${index + 1}` : name;
  return { title, detail: [...new Set(details)].join(" · ") };
}

/** A repeat starts one print job. The order total and old shop are not a new quote. */
export function ReorderPicker({ order, onClose, onChoose }: Props) {
  const colors = useThemeColors();
  return (
    <Sheet open title="Reorder an item" subtitle="Choose one to review options and current prices." onClose={onClose}>
      <ScrollView className="shrink" contentContainerClassName="px-4 pb-2">
        {order.productionItems?.map((item, index) => {
          const { title, detail } = describeLine(order, item, index);
          return (
            <Pressable
              key={item.id}
              accessibilityRole="button"
              accessibilityLabel={`Reorder ${title}, ${detail}`}
              onPress={() => onChoose(item)}
              className="gg-touch flex-row items-center gap-3 py-4"
              style={({ pressed }) => ({
                borderTopWidth: index === 0 ? 0 : 1,
                borderColor: colors.outlineSubtle,
                opacity: pressed ? 0.65 : 1,
              })}
            >
              <PrintSticker name={item.subcategoryCode === "document_printing" ? "document" : "layers"} size={40} />
              <View className="min-w-0 flex-1 gap-1">
                <Text className="text-body-lg font-bold text-text-primary">{title}</Text>
                <Text className="text-caption text-text-secondary">{detail}</Text>
              </View>
              <ChevronRight size={19} color={colors.textSecondary} aria-hidden />
            </Pressable>
          );
        })}
      </ScrollView>
    </Sheet>
  );
}
