import { BadgeCheck } from "lucide-react-native";
import { useEffect, useState } from "react";
import { Image, Text, View } from "react-native";

import { useThemeColors } from "@/hooks/useTheme";
import { formatPhp, getFileDownloadUrl } from "@/lib/api";
import { memberPerkLabel, memberPerkNote, memberPerkOf, orgInitials } from "@/lib/memberships";
import { discountAmount } from "@/lib/organization";

type OrganizationMark = { label: string; logoFileId?: string | null };

/** Only the published file can replace the initials, including during a replacement review. */
export function OrgTile({ entry, size = 48, round = false }: { entry: OrganizationMark; size?: number; round?: boolean }) {
  const id = entry.logoFileId;
  const [image, setImage] = useState<{ id: string; url: string } | null>(null);
  useEffect(() => {
    if (!id) return;
    let live = true;
    getFileDownloadUrl(id).then(
      ({ url }) => { if (live) setImage({ id, url }); },
      () => { if (live) setImage(null); },
    );
    return () => { live = false; };
  }, [id]);

  return (
    <View
      className="items-center justify-center overflow-hidden bg-org-tile"
      style={{ width: size, height: size, borderRadius: round ? size / 2 : size / 4 }}
      aria-hidden
    >
      {image && image.id === id ? (
        <Image testID="organization-logo" source={{ uri: image.url }} style={{ width: size, height: size }} onError={() => setImage(null)} />
      ) : (
        <Text className="font-bold text-action-yellow" style={{ fontSize: size * 0.33 }} numberOfLines={1} allowFontScaling={false}>
          {orgInitials(entry)}
        </Text>
      )}
    </View>
  );
}

export function MemberChip({ label, logoFileId }: OrganizationMark) {
  return (
    <View className="max-w-full flex-row items-center gap-1.5 rounded-card border border-outline px-3 py-1" testID="member-chip">
      <OrgTile entry={{ label, logoFileId }} size={22} round />
      <Text className="shrink text-caption font-bold text-text-primary">
        {label}
      </Text>
    </View>
  );
}

type PerkSource = Parameters<typeof memberPerkOf>[0];

/**
 * "Sample Guild member −₱10.00", wherever a client reads what an order costs.
 *
 * GRIDGO sends the perk already out of the total, so this row explains a total
 * rather than changing it. `label` names a share of a basket's one perk.
 */
export function MemberPerkRow({ source, label, divider = true }: { source: PerkSource; label?: string; divider?: boolean }) {
  const minor = memberPerkOf(source);
  if (!minor) return null;
  const name = label ?? memberPerkLabel(source);
  return (
    <View
      className={`flex-row items-baseline justify-between gap-4 py-3 ${divider ? "border-b border-outline-subtle" : ""}`}
      accessible
      accessibilityLabel={`${name}, minus ${formatPhp(minor)}`}
      testID="member-perk-row"
    >
      <Text className="min-w-0 shrink text-body text-text-secondary">{name}</Text>
      <Text className="shrink-0 text-right text-body font-medium text-success">{discountAmount(minor)}</Text>
    </View>
  );
}

/** Under the money: which use this is, and how many are left. Nothing to do. */
export function MemberPerkNote({ source }: { source: PerkSource }) {
  const colors = useThemeColors();
  const note = memberPerkNote(source);
  if (!note) return null;
  return (
    <View className="flex-row items-start gap-2" testID="member-perk-note">
      <BadgeCheck size={16} color={colors.success} strokeWidth={2} aria-hidden />
      <Text className="min-w-0 flex-1 text-caption text-text-secondary">{note}</Text>
    </View>
  );
}
