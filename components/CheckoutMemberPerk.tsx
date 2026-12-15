import { useState } from "react";
import { Text, View } from "react-native";

import { OrgTile } from "@/components/MemberParts";
import { Pressable } from "@/components/Pressable";
import { formatPhp, type CartQuote, type MemberPerkLine } from "@/lib/api";
import { isMonthly, percentOff } from "@/lib/memberships";

function uses(perk: MemberPerkLine) {
  if (isMonthly(perk)) return perk.left == null ? "" : `${perk.left} of ${perk.maxOrdersPerMonth} left this month`;
  return perk.maxOrdersPerTerm ? `Order ${perk.useNumber} of ${perk.maxOrdersPerTerm} this term` : "";
}

export function CheckoutMemberPerk({ quote, busy, onChoose }: {
  quote?: CartQuote | null;
  busy: boolean;
  onChoose: (id: string | null) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const choices = quote?.memberPerkChoices;
  if (!choices?.length) return null;
  const selected = quote?.memberPerk;
  const top = choices[0]!;
  const best = selected && selected.amountMinor === top.amountMinor;
  const title = (selected?.label ?? "Member perks") + (isMonthly(selected) ? ` · ${percentOff(selected)}` : "");
  const detail = selected
    ? [best && "Best member perk for this order", uses(selected)].filter(Boolean).join(" · ")
    : "No member perk applied";
  const choose = (id: string | null) => {
    setExpanded(false);
    onChoose(id);
  };
  return (
    <View className="gg-card gap-3 border-accent">
      <Pressable className="gg-touch flex-row items-center gap-3" accessibilityRole="button"
        accessibilityLabel="Change member perk" accessibilityHint={`${title}. ${detail}`}
        accessibilityState={{ expanded, disabled: busy }}
        disabled={busy} onPress={() => setExpanded(!expanded)}>
        <OrgTile entry={selected ?? top} size={40} />
        <View className="min-w-0 flex-1">
          <Text className="text-body font-bold text-text-primary">{title}</Text>
          <Text className="text-caption text-text-secondary">{detail}</Text>
        </View>
        <Text className="text-caption font-bold text-text-primary underline">{expanded ? "Close" : "Change"}</Text>
      </Pressable>
      {expanded ? (
        <>
          {choices.map((perk) => (
            <Pressable key={perk.membershipId} disabled={busy} accessibilityRole="radio"
              accessibilityState={{ checked: perk.membershipId === selected?.membershipId, disabled: busy }}
              className="gg-touch flex-row items-center gap-2 border-t border-outline-subtle py-2"
              onPress={() => choose(perk.membershipId)}>
              <OrgTile entry={perk} size={32} />
              <View className="min-w-0 flex-1">
                <Text className="text-body font-medium text-text-primary">{perk.label}</Text>
                <Text className="text-caption text-text-secondary">
                  {[isMonthly(perk) && percentOff(perk), uses(perk)].filter(Boolean).join(" · ")}
                </Text>
              </View>
              <Text className="text-body font-bold text-success">−{formatPhp(perk.amountMinor)}</Text>
            </Pressable>
          ))}
          {choices.some(isMonthly) ? (
            <Text className="text-caption text-text-secondary">
              Choosing a monthly perk removes your voucher. Choosing a voucher replaces the monthly perk.
            </Text>
          ) : null}
          <Pressable className="gg-touch justify-center" disabled={busy} accessibilityRole="button" onPress={() => choose(null)}>
            <Text className="text-button text-text-primary">Choose automatically</Text>
          </Pressable>
        </>
      ) : null}
    </View>
  );
}
