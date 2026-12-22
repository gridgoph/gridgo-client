import { useState } from "react";
import { Platform, ScrollView, Text, View } from "react-native";

import { PrimaryButton } from "@/components/PrimaryButton";
import { Sheet } from "@/components/Sheet";
import { ChoiceChips } from "@/components/express/ExpressChrome";
import { TextField } from "@/components/form/TextField";
import type { StoredFile } from "@/lib/api";
import { pageExample, pageRangeError } from "@/lib/documentPages";
import { filePageCount, selectedPages, type ExpressPrint } from "@/lib/express";
import { pageListText, parsePageList } from "@/lib/expressPreview";
import { useExpress } from "@/store/express";

/** Mount once per edit. An incomplete range must never become a request for every page. */
export function PageSelectionSheet({
  file,
  print,
  colour = false,
  onClose,
}: {
  file: StoredFile;
  print: ExpressPrint;
  colour?: boolean;
  onClose: () => void;
}) {
  const total = filePageCount(file) ?? 1;
  const [draft, setDraft] = useState(colour ? print.colourPages : (print.pageRange ?? ""));
  const [ranged, setRanged] = useState(colour || print.pageRange != null);
  const text = ranged ? draft.trim() : "";
  const error = pageRangeError(text, total);
  const printed = print.pageRange ? new Set(parsePageList(print.pageRange, total)) : null;
  const outside = colour && printed && !error && parsePageList(text, total)?.some((page) => !printed.has(page));
  const problem = outside ? "Choose only pages included in this print." : error;
  const valid = !problem && (colour || !ranged || !!text);
  const count = valid && !(colour && !text) ? selectedPages(total, text) : 0;
  const apply = () => {
    if (!valid) return;
    const next = text || null;
    if (colour) {
      if (text !== print.colourPages) useExpress.getState().changePrint(file.fileId, { colourPages: text });
    } else if (next !== print.pageRange) {
      const change: Partial<ExpressPrint> = { pageRange: next };
      // GRIDGO requires chosen colour pages to be a subset of the printed pages.
      if (next && print.colourMode === "choose" && print.colourPages) {
        const selected = new Set(parsePageList(next, total));
        const colours = parsePageList(print.colourPages, total) ?? [];
        change.colourPages = pageListText(colours.filter((page) => selected.has(page)));
      }
      useExpress.getState().changePrint(file.fileId, change);
    }
    onClose();
  };
  const label = colour ? "Colour pages" : "Pages to print";
  return (
    <Sheet open onClose={onClose} title={label}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerClassName="gap-3 px-4 pb-2 pt-3">
        <Text className="text-body text-text-secondary" numberOfLines={2} ellipsizeMode="middle">
          {file.originalFilename} · {total} {total === 1 ? "page" : "pages"}
        </Text>
        {colour ? (
          <Text className="text-body text-text-secondary">
            {print.pageRange ? `Printing pages ${print.pageRange}. ` : ""}Leave blank for all B&amp;W.
          </Text>
        ) : (
          <ChoiceChips
            label="Pages"
            options={[
              { value: "all", label: total === 1 ? "Page 1" : `All ${total}` },
              { value: "range", label: "Choose pages" },
            ]}
            value={ranged ? "range" : "all"}
            onChange={(value) => setRanged(value === "range")}
          />
        )}
        {ranged ? (
          <View className="gap-1.5">
            <TextField
              value={draft}
              onChangeText={setDraft}
              placeholder={`e.g. ${colour && print.pageRange ? print.pageRange.split(",")[0] : pageExample(total)}`}
              accessibilityLabel={label}
              keyboardType={Platform.OS === "ios" ? "numbers-and-punctuation" : "default"}
              autoCorrect={false}
              returnKeyType="done"
              onSubmitEditing={apply}
              invalid={!!problem}
            />
            {problem ? <Text className="text-body text-error" accessibilityRole="alert">{problem}</Text> : null}
          </View>
        ) : null}
        <PrimaryButton
          label={colour ? "Apply colours" : count ? `Use ${count} ${count === 1 ? "page" : "pages"}` : "Apply pages"}
          disabled={!valid}
          onPress={apply}
        />
      </ScrollView>
    </Sheet>
  );
}
