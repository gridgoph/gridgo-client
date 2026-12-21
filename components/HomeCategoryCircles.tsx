import { Text, useWindowDimensions, View } from "react-native";

import { HomeCategoryIcon } from "@/components/HomeCategoryIcon";
import { Pressable } from "@/components/Pressable";
import { pagePadding } from "@/constants/theme";
import { useFontScale } from "@/hooks/useFontScale";
import { categoryCircleName, categoryGlyph } from "@/lib/categoryLook";
import { DOCS_CATEGORY_CODE } from "@/lib/docsPage";
import { canonicalCategoryCode, type ProductCategory } from "@/lib/productCategories";

type Props = {
  categories: ProductCategory[];
  onPress: (category: ProductCategory) => void;
  /** The bolt belongs to the Docs button and has no separate action. */
  expressBadge?: boolean;
};

const MAX_LABEL_SCALE = 1.5;
const MIN_COLUMN = 52; // 48pt illustration plus horizontal padding.

// At 12pt, five labels plus the gaps between them need about 240pt.
// Preserve the larger caption size by wrapping only when space runs out.
export function categoryRowWraps(width: number, fontScale: number): boolean {
  const available = width - 2 * pagePadding;
  return available < Math.max(5 * MIN_COLUMN, 240 * Math.min(fontScale, MAX_LABEL_SCALE));
}

export function HomeCategoryCircles({ categories, onPress, expressBadge = false }: Props) {
  const { width } = useWindowDimensions();
  const fontScale = useFontScale();
  const wrapped = categoryRowWraps(width, fontScale);
  // Remount when switching layouts so native buttons drop their previous column widths.
  return (
    <View
      key={wrapped ? "grid" : "row"}
      testID="home-category-circles"
      className={wrapped ? "flex-row flex-wrap justify-center gap-y-3" : "flex-row"}
    >
      {categories.slice(0, 5).map((category) => {
        const glyph = categoryGlyph(category);
        const express = expressBadge && canonicalCategoryCode(category.code) === DOCS_CATEGORY_CODE;
        // Give Marketing and Prototype more room than the short labels.
        const flex = glyph === "megaphone" || glyph === "box" ? 1.25 : glyph === "book" ? 0.85 : 1;
        return (
          <Pressable
            key={category.code}
            onPress={() => onPress(category)}
            accessibilityRole="button"
            accessibilityLabel={express ? `${category.name}, with Express` : category.name}
            className="items-center gap-1 px-0.5"
            style={({ pressed }) => ({
              ...(wrapped ? { width: "33.333%" } : { flex, minWidth: MIN_COLUMN }),
              opacity: pressed ? 0.6 : 1,
            })}
          >
            <HomeCategoryIcon glyph={glyph} express={express} />
            <Text
              className="text-center text-caption font-medium text-text-primary"
              numberOfLines={1}
              maxFontSizeMultiplier={MAX_LABEL_SCALE}
              adjustsFontSizeToFit
              minimumFontScale={0.85}
            >
              {categoryCircleName(category)}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}
