import { CircleAlert, CircleCheck, Link2, LoaderCircle, X } from "lucide-react-native";
import { Text, View } from "react-native";

import { DesignLinkField } from "@/components/DesignLinkField";
import { Pressable } from "@/components/Pressable";
import { useThemeColors } from "@/hooks/useTheme";
import type { ArtworkLink } from "@/lib/api";
import { checkKey, designLinkPhrase, linkDisplay, linkLabel, linkVerdict, parseDesignLink } from "@/lib/designLink";
import { EXPRESS_LINK_FIELD, EXPRESS_LINK_FORMATS } from "@/lib/expressDesignLinks";
import { useDesignLink } from "@/store/designLink";
import { useExpress } from "@/store/express";

/**
 * One design link on the Express order, as a row in the Files list: what it
 * is, the check's answer, and a way to take it off. The answer is the
 * regular artwork step's (`linkVerdict`); a link only lands here once that
 * answer let it through.
 */
export function ExpressLinkRow({ link, divided }: { link: ArtworkLink; divided: boolean }) {
  const colors = useThemeColors();
  const state = useDesignLink((s) => s.checks[checkKey(link)]);
  const verdict = linkVerdict(state);
  const checking = state?.phase === "checking";
  const label = linkLabel(link);
  const failed = verdict?.blocks === true;
  // The address, so two links from one provider are told apart; the answer rides on the mark.
  const caption = checking ? "Checking who can open this link…" : failed ? (verdict?.title ?? "") : linkDisplay(link.url);
  return (
    <View className={divided ? "flex-row items-center gap-3 border-t border-outline-subtle py-2 pl-4" : "flex-row items-center gap-3 py-2 pl-4"}>
      <View className="h-10 w-10 items-center justify-center rounded-md bg-surface-variant">
        <Link2 size={20} color={colors.textSecondary} strokeWidth={2} aria-hidden />
      </View>
      <View className="min-w-0 flex-1">
        <Text className="text-body font-medium text-text-primary" numberOfLines={1}>
          {label}
        </Text>
        <Text
          className={failed ? "text-caption text-error" : "text-caption text-text-muted"}
          numberOfLines={failed ? 2 : 1}
          ellipsizeMode="middle"
        >
          {caption}
        </Text>
      </View>
      <View
        accessible
        accessibilityRole="image"
        accessibilityLabel={checking ? "Checking" : failed ? "Cannot be opened" : (verdict?.title ?? "Ready")}
      >
        {checking ? (
          <LoaderCircle size={20} color={colors.textMuted} strokeWidth={2} aria-hidden />
        ) : failed ? (
          <CircleAlert size={20} color={colors.error} strokeWidth={2} aria-hidden />
        ) : (
          <CircleCheck size={20} color={colors.success} strokeWidth={2} aria-hidden />
        )}
      </View>
      <Pressable
        onPress={() => useExpress.getState().removeLink(link)}
        accessibilityRole="button"
        accessibilityLabel={`Remove ${label}`}
        className="gg-touch items-center justify-center"
      >
        <X size={18} color={colors.textMuted} strokeWidth={2} aria-hidden />
      </Pressable>
    </View>
  );
}

/** Check and keep a pasted link: proven public, it goes onto the order's links. */
export function commitExpressLink(text: string, options?: { recheck?: boolean }) {
  return useDesignLink
    .getState()
    .commitTo(EXPRESS_LINK_FIELD, text, EXPRESS_LINK_FORMATS, (link) => useExpress.getState().addLink(link), options);
}

/**
 * The "Paste a link" field: the regular artwork step's `DesignLinkField`,
 * with the same providers, check and wording, filling the order's links.
 */
export function ExpressLinkField() {
  const value = useDesignLink((s) => s.drafts[EXPRESS_LINK_FIELD] ?? "");
  const committed = useDesignLink((s) => s.committed[EXPRESS_LINK_FIELD] ?? "");
  const checks = useDesignLink((s) => s.checks);
  const saving = useDesignLink((s) => s.saving[EXPRESS_LINK_FIELD] === true);
  const saveError = useDesignLink((s) => s.saveError[EXPRESS_LINK_FIELD] ?? null);
  const hasLinks = useExpress((s) => s.links.length > 0);
  const parsed = committed ? parseDesignLink(committed, EXPRESS_LINK_FORMATS) : null;
  const state = parsed?.ok ? checks[checkKey(parsed.link)] : undefined;
  const setDraft = (text: string) => useDesignLink.getState().setDraft(EXPRESS_LINK_FIELD, text);

  return (
    <DesignLinkField
      title={hasLinks ? "Add a design link" : "Design link"}
      value={value}
      onChangeText={setDraft}
      onCommit={(text) => void commitExpressLink(text)}
      onClear={() => {
        setDraft("");
        void commitExpressLink("");
      }}
      onRecheck={() => void commitExpressLink(value, { recheck: true })}
      phrase={designLinkPhrase(EXPRESS_LINK_FORMATS)}
      takesCanva
      checking={state?.phase === "checking"}
      saving={saving}
      verdict={linkVerdict(state)}
      inputError={parsed && !parsed.ok ? parsed.message : null}
      saveError={saveError}
      savedUnchecked={false}
    />
  );
}

/** A link is being checked or kept: the Files step waits for its answer. */
export function useExpressLinkBusy(): boolean {
  const saving = useDesignLink((s) => s.saving[EXPRESS_LINK_FIELD] === true);
  const committed = useDesignLink((s) => s.committed[EXPRESS_LINK_FIELD] ?? "");
  const checking = useDesignLink((s) => {
    const parsed = committed ? parseDesignLink(committed, EXPRESS_LINK_FORMATS) : null;
    return parsed?.ok ? s.checks[checkKey(parsed.link)]?.phase === "checking" : false;
  });
  return saving || checking;
}
