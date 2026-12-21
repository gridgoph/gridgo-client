import { ChevronRight, X } from "lucide-react-native";
import { PrintSticker } from "@/components/PrintSticker";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AccessibilityInfo,
  Keyboard,
  Platform,
  Pressable,
  Text,
  TextInput,
  View,
  type TextStyle,
} from "react-native";
import { oneOrderOn } from "@/lib/oneOrder";
import { usePlatformSettings } from "@/store/platformSettings";
import { ServiceResults, serviceHref } from "@/components/oneOrder/Services";
import { useFocusEffect, useRouter } from "expo-router";

import { useFontScale } from "@/hooks/useFontScale";
import { useThemeColors } from "@/hooks/useTheme";
import { homeSearch, homeSearchAnnouncement, splitMatch } from "@/lib/homeSearch";
import type { ProductCategory, ProductSubcategory } from "@/lib/productCategories";

type Props = {
  categories: ProductCategory[];
  /** A result was chosen: continue exactly as picking it in the picker does. */
  onPick: (category: ProductCategory, subcategory: ProductSubcategory) => void;
  /** The full picker, carrying the query when there is one worth carrying. */
  onOpenPicker: (query: string | null) => void;
  /**
   * The field wants room under it. Home scrolls it up so the results sit
   * between the field and the keyboard rather than behind the keyboard.
   */
  onActivate?: () => void;
  /** The results opened or closed, so Home can stand the board aside. */
  onResultsChange?: (showing: boolean) => void;
  /** What the empty field says. Home greets the client by first name here. */
  placeholder?: string;
};

/** How long the results sit still before a screen reader hears the count. */
const ANNOUNCE_AFTER_MS = 600;

/**
 * Home's search, typed into where it sits (gridgo-client#137).
 *
 * It used to be a button into the picker, on the reasoning that a real input
 * would keep a second search state in step with the picker's. Clients asked to
 * type here instead, and the answer to that worry is that there is still one
 * search: `lib/homeSearch.ts` reads the picker's own `searchSubcategories` and
 * only cuts it to a dropdown. Picking a result goes through the same
 * `useStartPrintJob` the picker uses, and "See all" hands the query to the
 * picker, which still owns the long list and the categories' audience lines.
 *
 * The dropdown is laid out inline, not floated over the board. On Android a
 * child drawn outside its parent's box receives no touches, so an overlay
 * dropdown would paint results nobody could tap. Inline, it takes the board's
 * place while it is open — the picker does the same with its categories — so
 * the results are the one list under the field rather than a second card
 * stacked on the first. Home scrolls the field to the top so it has room.
 *
 * It closes when the keyboard goes — a tap outside, Android back, a drag —
 * and keeps what was typed, so tapping the field again brings the same
 * results back. It is ink, not yellow: the floating "+" is still the screen's
 * one primary action.
 */
export function HomeSearch({
  categories,
  onPick,
  onOpenPicker,
  onActivate,
  onResultsChange,
  placeholder,
}: Props) {
  const colors = useThemeColors();
  const fontScale = useFontScale();
  const largeText = fontScale > 1.25;
  const hint = placeholder ?? "What are you printing?";
  const inputRef = useRef<TextInput>(null);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [focused, setFocused] = useState(false);
  const focusedRef = useRef(false);
  const containerRef = useRef<View>(null);

  const search = useMemo(() => homeSearch(categories, query), [categories, query]);
  const unified = usePlatformSettings(s => oneOrderOn(s.settings));
  const router = useRouter();
  const showResults = open && search.searching;

  useEffect(() => {
    onResultsChange?.(showResults);
    // The page is only tall enough to lift the field once the results exist.
    if (showResults) onActivate?.();
  }, [showResults, onResultsChange, onActivate]);

  const close = useCallback(() => {
    setOpen(false);
    inputRef.current?.blur();
  }, []);

  useEffect(() => {
    const hide = Keyboard.addListener("keyboardDidHide", () => {
      if (focusedRef.current) close();
    });
    // The keyboard's own height only exists once it is up; scroll again then.
    const show = Keyboard.addListener("keyboardDidShow", () => {
      if (focusedRef.current) onActivate?.();
    });
    return () => {
      hide.remove();
      show.remove();
    };
  }, [close, onActivate]);

  // Leaving Home by any route — a category row, a tab — takes the keyboard
  // with it rather than leaving it up over the next screen.
  useFocusEffect(
    useCallback(() => () => {
      setOpen(false);
      inputRef.current?.blur();
    }, []),
  );

  /*
    On web, focus moves to a result on pointer-down, before the press lands,
    and Tab walks from the field into the results. Closing on the field's own
    blur would take the row away under the pointer, so the whole search —
    field and results — is one focus region, and it closes when focus leaves
    it. Escape closes it from anywhere inside.
  */
  useEffect(() => {
    if (Platform.OS !== "web") return;
    const node = containerRef.current as unknown as HTMLElement | null;
    if (!node) return;
    const onFocusOut = (event: FocusEvent) => {
      if (!node.contains(event.relatedTarget as Node | null)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpen(false);
      inputRef.current?.focus();
    };
    node.addEventListener("focusout", onFocusOut);
    node.addEventListener("keydown", onKeyDown);
    return () => {
      node.removeEventListener("focusout", onFocusOut);
      node.removeEventListener("keydown", onKeyDown);
    };
  }, []);

  useEffect(() => {
    if (!showResults || unified) return;
    const timer = setTimeout(() => {
      AccessibilityInfo.announceForAccessibility(homeSearchAnnouncement(search, query));
    }, ANNOUNCE_AFTER_MS);
    return () => clearTimeout(timer);
  }, [showResults, search, query, unified]);

  const pick = (category: ProductCategory, subcategory: ProductSubcategory) => {
    setQuery("");
    close();
    onPick(category, subcategory);
  };

  const openPicker = (carry: boolean) => {
    const typed = query.trim();
    close();
    onOpenPicker(carry && typed ? typed : null);
  };

  const more = search.total - search.rows.length;

  return (
    <View ref={containerRef}>
      {/* Focus is drawn on the whole field, as on the picker's. */}
      <View
        testID="home-search-pill"
        className={
          focused
            ? `min-h-12 flex-row items-center gap-3 ${largeText ? "rounded-xl" : "rounded-pill"} border-2 border-accent bg-surface px-4`
            : `min-h-12 flex-row items-center gap-3 ${largeText ? "rounded-xl" : "rounded-pill"} border border-outline bg-surface px-4`
        }
      >
        <PrintSticker name="search" size={23} />
        <View className="relative min-w-0 flex-1 justify-center">
          {/* Android EditText wraps long hints onto a clipped second line even when single-line;
              at large text sizes draw a single-line Text hint instead while keeping 1.0x native. */}
          {largeText && !query ? (
            <View
              pointerEvents="none"
              aria-hidden
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
              style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0, justifyContent: "center" }}
            >
              <Text
                testID="home-search-placeholder"
                numberOfLines={1}
                ellipsizeMode="tail"
                maxFontSizeMultiplier={1.5}
                className="text-body text-text-secondary"
              >
                Search prints
              </Text>
            </View>
          ) : null}
          <TextInput
            ref={inputRef}
            className="min-h-12 min-w-0 w-full py-2.5 text-body text-text-primary"
            style={INPUT_STYLE}
            numberOfLines={1}
            maxFontSizeMultiplier={largeText ? 1.5 : undefined}
            value={query}
            onChangeText={(text) => {
              setQuery(text);
              setOpen(true);
            }}
            onFocus={() => {
              focusedRef.current = true;
              setFocused(true);
              setOpen(true);
              onActivate?.();
            }}
            onBlur={() => {
              focusedRef.current = false;
              setFocused(false);
              // A phone only blurs the field when the keyboard goes: a tap on a
              // result keeps it (`keyboardShouldPersistTaps`). Web closes above.
              if (Platform.OS !== "web") setOpen(false);
            }}
            // Android keeps the field focused when back hides the keyboard, so a
            // second tap raises no focus event. It still presses.
            onPressIn={() => setOpen(true)}
            onSubmitEditing={() => {
              if (search.searching) openPicker(true);
            }}
            placeholder={hint}
            placeholderTextColor={largeText ? "transparent" : colors.textSecondary}
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="search"
            accessibilityLabel="Search what GRIDGO prints"
            accessibilityHint="Matching categories appear below as you type"
          />
        </View>
        {query ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Clear search"
            onPress={() => {
              setQuery("");
              inputRef.current?.focus();
            }}
            className="gg-touch items-center justify-center"
          >
            <X size={18} color={colors.textSecondary} strokeWidth={2} />
          </Pressable>
        ) : null}
      </View>

      {showResults && unified ? (
        <View className="mt-3">
          <ServiceResults query={query} category="" pick={(service, box) => {
            close();
            router.push(serviceHref(query, service, box));
          }} />
        </View>
      ) : showResults ? (
        <View className="mt-2 gg-card-flush" testID="home-search-results">
          {search.rows.length ? (
            search.rows.map((row, index) => (
              <View key={`${row.category.code}/${row.subcategory.code}`}>
                {index > 0 ? <View className="gg-divider" /> : null}
                <ResultRow
                  name={row.subcategory.name}
                  caption={row.caption}
                  query={query}
                  accessibilityLabel={`${row.subcategory.name}, in ${row.category.name}`}
                  onPress={() => pick(row.category, row.subcategory)}
                />
              </View>
            ))
          ) : (
            <View className="px-4 py-4" accessible>
              <Text className="text-body-lg font-medium text-text-primary">
                Nothing matches “{query.trim()}”
              </Text>
              <Text className="mt-1 text-body text-text-muted">
                GRIDGO may still print it. Each category lists more than its name says.
              </Text>
            </View>
          )}

          {more > 0 || !search.rows.length ? (
            <>
              <View className="gg-divider" />
              <Pressable
                accessibilityRole="button"
                onPress={() => openPicker(more > 0)}
                className="gg-touch flex-row items-center gap-3 bg-surface-variant px-4 py-3"
              >
                {({ pressed }) => (
                  <>
                    <Text className="flex-1 text-button text-text-primary">
                      {more > 0 ? `See all ${search.total} matches` : "Browse every category"}
                    </Text>
                    <ChevronRight size={18} color={colors.textMuted} strokeWidth={2} />
                    {pressed ? (
                      <View pointerEvents="none" className="gg-pressed absolute inset-0" />
                    ) : null}
                  </>
                )}
              </Pressable>
            </>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

function ResultRow({
  name,
  caption,
  query,
  accessibilityLabel,
  onPress,
}: {
  name: string;
  caption: string;
  query: string;
  accessibilityLabel: string;
  onPress: () => void;
}) {
  const colors = useThemeColors();

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      className="gg-touch flex-row items-center gap-3 px-4 py-3"
    >
      {({ pressed }) => (
        <>
          <View className="min-w-0 flex-1">
            <Matched
              text={name}
              query={query}
              className="text-body-lg text-text-primary"
            />
            <Matched
              text={caption}
              query={query}
              className="mt-0.5 text-caption text-text-muted"
            />
          </View>
          <ChevronRight size={18} color={colors.textMuted} strokeWidth={2} />
          {pressed ? <View pointerEvents="none" className="gg-pressed absolute inset-0" /> : null}
        </>
      )}
    </Pressable>
  );
}

/**
 * The typed part in bold, the rest regular — the way a client checks at a
 * glance that the row is the thing they meant.
 */
function Matched({ text, query, className }: { text: string; query: string; className: string }) {
  const parts = splitMatch(text, query);
  return (
    <Text className={className} numberOfLines={1}>
      {parts ? (
        <>
          {parts.before}
          <Text className="font-bold text-text-primary">{parts.match}</Text>
          {parts.after}
        </>
      ) : (
        text
      )}
    </Text>
  );
}

/**
 * The wrapper carries the focus ring, so the input must not draw its own.
 * `outlineStyle` is a react-native-web style with no native counterpart.
 */
const INPUT_STYLE = { outlineStyle: "none", textAlignVertical: "center" } as unknown as TextStyle;
