import * as Linking from "expo-linking";
import { Check, ChevronRight, Copy, Link2, QrCode, Share2, Users } from "lucide-react-native";
import { useState } from "react";
import { Share, Text, useWindowDimensions, View } from "react-native";
import { Pressable } from "@/components/Pressable";
import Svg, { Path, Rect } from "react-native-svg";

import { PrintSticker } from "@/components/PrintSticker";
import { QuickActionIcon } from "@/components/QuickActionIcon";
import { Sheet } from "@/components/Sheet";
import { claimSlip } from "@/constants/theme";
import { useThemeColors } from "@/hooks/useTheme";
import * as api from "@/lib/api";
import { APP_UPDATE_SOURCE } from "@/lib/appUpdate";
import { copyText } from "@/lib/copyText";
import {
  clockTime,
  deliveryShareLine,
  filesLine,
  firstName,
  initials,
  inviteLink,
  inviteMessage,
  pagesLine,
  peopleLine,
  shareView,
  timeLeft,
  trackingStops,
} from "@/lib/expressGroup";
import { encodeQr, qrPath } from "@/lib/qr";

const QUIET_ZONE = 4;

/** Separate the timer from the group name so both can grow at large text sizes. */
export function GroupHeader({ group, now, host }: { group: api.ExpressGroup; now: number; host: boolean }) {
  const open = group.state === "open";
  const target = open ? group.closesAt : group.payBy;
  const left = timeLeft(target, now);
  const closing = clockTime(target);
  const share = deliveryShareLine(group);
  const delivery = group.fulfillmentMode === "delivery";
  const progress = group.people > 0 ? Math.min(1, group.printingPeople / group.people) : 0;
  const groupName = host ? "Your group" : `${firstName(group.host.name)}’s group`;
  const deadline = open ? "Files by" : host ? "Pay by" : "Host pays by";
  const progressText = `${group.printingPeople} of ${group.people} added files`;

  return (
    <View className="gg-card gap-3">
      <View className="flex-row items-center gap-3">
        {delivery ? <QuickActionIcon name="track" disabled={false} size={40} /> : <PrintSticker name="bag" size={40} />}
        <View className="min-w-0 flex-1">
          <Text className="text-body-lg font-bold text-text-primary" accessibilityRole="header">{groupName}</Text>
          <Text className="text-body text-text-secondary">{delivery ? "One delivery" : "Pickup · No delivery fee"}</Text>
        </View>
      </View>
      <View className="flex-row flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <Text className="text-body font-medium text-text-primary">
          {left && closing ? `${deadline} ${closing}` : open ? "Files are closing" : "Checking payment status"}
        </Text>
        {left ? (
          <Text
            className="text-h3 font-bold text-text-primary"
            accessibilityLabel={`${left} left to ${open ? "add files" : "pay"}`}
            style={{ fontVariant: ["tabular-nums"] }}
          >
            {left}
          </Text>
        ) : null}
      </View>
      <View className="gap-1.5">
        <View
          className="h-1.5 overflow-hidden rounded-pill bg-surface-variant"
          accessibilityRole="progressbar"
          accessibilityLabel="Files added"
          accessibilityValue={{ min: 0, now: group.printingPeople, max: group.people, text: progressText }}
        >
          <View className="h-1.5 rounded-pill bg-accent" style={{ width: `${Math.round(progress * 100)}%` }} />
        </View>
        <Text className="text-caption text-text-secondary" aria-hidden>{progressText}</Text>
        {share ? (
          <Text className="text-caption text-text-secondary" accessibilityLabel={`Delivery ${api.formatPhp(share.shareMinor)} each${share.fareMinor != null && share.fareMinor !== share.shareMinor ? " instead of " + api.formatPhp(share.fareMinor) : ""}`}>
            Delivery <Text className="font-bold text-text-primary">{api.formatPhp(share.shareMinor)}</Text> each
            {share.fareMinor != null && share.fareMinor !== share.shareMinor ? (
              <Text className="text-text-muted" style={{ textDecorationLine: "line-through" }}>  {api.formatPhp(share.fareMinor)}</Text>
            ) : null}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

function MoneyRow({ label, value, strong = false, struck = null }: { label: string; value: string; strong?: boolean; struck?: string | null }) {
  return (
    <View className="flex-row flex-wrap items-center justify-between gap-x-3 py-0.5">
      <Text className={strong ? "text-body font-bold text-text-primary" : "text-body text-text-secondary"}>{label}</Text>
      <Text className={strong ? "text-body font-bold text-text-primary" : "text-body text-text-primary"}>
        {struck ? (
          <>
            <Text className="text-text-muted" style={{ textDecorationLine: "line-through" }}>
              {struck}
            </Text>{" "}
          </>
        ) : null}
        {value}
      </Text>
    </View>
  );
}

/**
 * What this person owes the host and why: their pages, their prints, their
 * share of the one delivery fee. No page price, no fee breakdown.
 */
export function MyShareCard({
  group,
  host,
  children,
}: {
  group: api.ExpressGroup;
  host: boolean;
  /** The file action, under the breakdown. */
  children?: React.ReactNode;
}) {
  const view = shareView(group.me);
  const delivery = group.fulfillmentMode === "delivery";
  const estimated = group.state === "open" || group.state === "checkout_open";
  const fare = host ? (group.deliveryFeeMinor ?? null) : null;
  const hostName = firstName(group.host.name);
  if (!host && !estimated && !delivery && view.kind === "priced" && view.owedMinor === view.printsMinor) {
    const owes = view.owedMinor > 0;
    return (
      <View className="gg-card gap-2">
        <View className="flex-row items-center gap-3">
          <PrintSticker name="wallet" size={36} />
          <View className="min-w-0 flex-1">
            <Text className="text-body font-bold text-text-primary">
              {!owes ? "Nothing to repay" : group.me.paidBack ? `You paid ${hostName}` : `You owe ${hostName}`}
            </Text>
            <Text className="text-caption text-text-secondary">{filesLine(group.me.fileCount)} · {pagesLine(view.pages)}</Text>
          </View>
        </View>
        <Text className="text-h2 text-text-primary">{api.formatPhp(view.owedMinor)}</Text>
        {owes && !group.me.paidBack ? <Text className="text-body text-text-secondary">Pay by cash or e-wallet.</Text> : null}
        {children}
      </View>
    );
  }
  return (
    <View className="gg-card gap-2">
      <Text className="text-body-lg font-bold text-text-primary">{host ? "Your prints" : view.kind === "none" ? "Your files" : group.me.paidBack || estimated ? "Your share" : "What you owe"}</Text>
      {view.kind === "none" ? (
        <Text className="text-body text-text-secondary">
          {host ? "You can host without printing." : "Add your files to see your share."}
        </Text>
      ) : view.kind === "pending" ? (
        <Text className="text-body text-text-secondary">
          {filesLine(group.me.fileCount)} · {pagesLine(view.pages)}. Waiting for a printer’s price.
        </Text>
      ) : (
        <View className="gap-0.5">
          <MoneyRow label={`Prints · ${pagesLine(view.pages)}`} value={api.formatPhp(view.printsMinor)} />
          {delivery ? (
            <MoneyRow
              label={host ? "Delivery, after shares" : "Your delivery share"}
              value={api.formatPhp(view.deliveryMinor)}
              struck={fare != null && fare !== view.deliveryMinor ? api.formatPhp(fare) : null}
            />
          ) : null}
          <View className="my-1 h-px bg-outline-subtle" />
          {host ? (
            <MoneyRow label={estimated ? "Estimated share" : "Your part"} value={api.formatPhp(view.owedMinor)} strong />
          ) : (
            <MoneyRow label={group.me.paidBack ? `You paid ${hostName}` : estimated ? "Estimated share" : `You owe ${hostName}`} value={api.formatPhp(view.owedMinor)} strong />
          )}
        </View>
      )}
      {!host && !group.me.paidBack && view.kind === "priced" && view.owedMinor > 0 ? (
        <Text className="text-caption text-text-muted">
          {estimated ? `${hostName} pays at checkout. Repay them outside the app.` : `Pay ${hostName} back by cash or e-wallet.`}
        </Text>
      ) : null}
      {children}
    </View>
  );
}

/** One person in the host's list: files, pages, and what they owe. */
export function MemberRow({
  member,
  isHostRow,
  divided,
  onManage,
  showPaidBack,
  hideAmount = false,
}: {
  member: api.ExpressGroupAmount;
  isHostRow: boolean;
  divided: boolean;
  onManage: (() => void) | null;
  showPaidBack: boolean;
  hideAmount?: boolean;
}) {
  const colors = useThemeColors();
  const view = shareView(member);
  const { fontScale } = useWindowDimensions();
  const facts = !member.fileCount ? "No files" : `${filesLine(member.fileCount)} · ${pagesLine(member.pageCount ?? 0)}`;
  // Without any files the host can still cover the difference on whole-peso delivery shares.
  const adjustment = isHostRow && !member.fileCount && member.amountOwedMinor != null && member.amountOwedMinor !== 0;
  const amount = adjustment ? member.amountOwedMinor : view.kind === "priced" ? view.owedMinor : null;
  const owed = hideAmount ? null : amount == null ? (view.kind === "pending" ? "Not priced" : null)
    : amount < 0 ? `−${api.formatPhp(-amount)}` : api.formatPhp(amount);
  const caption = adjustment ? "Delivery rounding" : isHostRow ? "Your part" : member.paidBack ? "Paid back" : amount === 0 ? "Nothing owed" : showPaidBack ? "Not paid back" : "Owes you";
  const label = [member.name, facts, owed && caption, owed].filter(Boolean).join(". ");
  const content = (
    <>
      {fontScale < 1.4 ? (
        <View aria-hidden className={member.fileCount > 0 ? "h-9 w-9 items-center justify-center rounded-pill bg-accent" : "h-9 w-9 items-center justify-center rounded-pill bg-surface-variant"}>
          <Text className={member.fileCount > 0 ? "text-caption font-bold text-accent-on" : "text-caption font-bold text-text-secondary"}>
            {initials(member.name)}
          </Text>
        </View>
      ) : null}
      <View className="min-w-0 flex-1 flex-row flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <View className="gap-0.5" style={{ flexBasis: 124, flexGrow: 1, maxWidth: "100%" }}>
          <Text className="text-body font-medium text-text-primary">
            {isHostRow ? `${member.name} (you)` : member.name}
          </Text>
          <Text className="text-caption text-text-secondary">{facts}</Text>
        </View>
        {owed ? (
          <View className="max-w-full gap-0.5" style={{ alignItems: fontScale > 1.35 ? "flex-start" : "flex-end" }}>
            <Text className="text-body font-bold text-text-primary">{owed}</Text>
            {amount != null ? <Text className={member.paidBack && !isHostRow ? "text-caption text-success" : "text-caption text-text-secondary"}>{caption}</Text> : null}
          </View>
        ) : null}
      </View>
      {onManage ? <ChevronRight size={18} color={colors.textMuted} strokeWidth={2} aria-hidden /> : null}
    </>
  );
  const row = divided ? "min-h-14 flex-row items-center gap-3 border-t border-outline-subtle px-4 py-3" : "min-h-14 flex-row items-center gap-3 px-4 py-3";
  return onManage ? (
    <Pressable
      onPress={onManage}
      accessibilityRole="button"
      accessibilityLabel={`${label}. Manage`}
      className={row}
      style={({ pressed }) => (pressed ? { opacity: 0.7 } : undefined)}
    >
      {content}
    </Pressable>
  ) : (
    <View className={row} accessible accessibilityLabel={label}>
      {content}
    </View>
  );
}

/** The host's list of everyone, with the whole total under it. */
export function MembersCard({
  group,
  onManage,
  showPaidBack,
}: {
  group: api.ExpressGroup;
  onManage: ((member: api.ExpressGroupAmount) => void) | null;
  showPaidBack: boolean;
}) {
  const members = group.members ?? [];
  return (
    <View className="gap-2">
      <View className="flex-row flex-wrap items-end justify-between gap-x-2">
        <Text className="text-body-lg font-bold text-text-primary">Everyone</Text>
        <Text className="text-caption text-text-muted">{peopleLine(group.people)}</Text>
      </View>
      <View className="gg-card-flush">
        {members.map((member, index) => (
          <MemberRow
            key={member.userId}
            member={member}
            isHostRow={member.userId === group.host.id}
            divided={index > 0}
            onManage={onManage && member.userId !== group.host.id ? () => onManage(member) : null}
            showPaidBack={showPaidBack}
          />
        ))}
        {group.totalMinor != null && group.printingPeople > 0 ? (
          <View className="flex-row flex-wrap items-center justify-between gap-x-3 border-t border-outline-subtle px-4 py-3">
            <Text className="text-body font-bold text-text-primary">{group.state === "open" || group.state === "checkout_open" ? "Estimated total" : "Group total"}</Text>
            <Text className="text-body font-bold text-text-primary">{api.formatPhp(group.totalMinor)}</Text>
          </View>
        ) : group.quoteStatus === "pending" && group.printingPeople > 0 ? (
          <Text className="border-t border-outline-subtle px-4 py-3 text-caption text-text-muted">
            No shop can price the group right now. Shares show once one can.
          </Text>
        ) : null}
      </View>
    </View>
  );
}

/**
 * The host's Manage sheet for one person: the paid-back tick (tracking only,
 * GRIDGO never collects from members) and removal before checkout.
 */
export function ManageSheet({
  member,
  canRemove,
  busy,
  error,
  onClose,
  onPaidBack,
  onRemove,
}: {
  member: api.ExpressGroupAmount | null;
  canRemove: boolean;
  busy: boolean;
  error: string | null;
  onClose: () => void;
  onPaidBack: (paidBack: boolean) => void;
  onRemove: () => void;
}) {
  const colors = useThemeColors();
  const view = shareView(member);
  return (
    <Sheet open={member != null} onClose={onClose} title={member?.name ?? ""} subtitle={view.kind === "priced" ? `${member?.paidBack ? "Paid back" : "Owes you"} ${api.formatPhp(view.owedMinor)}` : undefined}>
      <View className="gap-3 px-4 pb-2 pt-3">
        <Pressable
          onPress={() => member && onPaidBack(!member.paidBack)}
          disabled={busy}
          accessibilityRole="checkbox"
          accessibilityState={{ checked: member?.paidBack === true, disabled: busy }}
          className="min-h-14 flex-row items-center gap-3 rounded-card border border-outline bg-surface px-3 py-2"
        >
          <View className={member?.paidBack ? "h-6 w-6 items-center justify-center rounded-md bg-accent" : "h-6 w-6 rounded-md border-2 border-outline"}>
            {member?.paidBack ? <Check size={16} color={colors.accentOn} strokeWidth={3} aria-hidden /> : null}
          </View>
          <View className="min-w-0 flex-1">
            <Text className="text-body font-medium text-text-primary">Paid me back</Text>
            <Text className="text-caption text-text-muted">Only you record repayments.</Text>
          </View>
        </Pressable>
        {error ? (
          <Text className="text-caption text-error" accessibilityRole="alert">
            {error}
          </Text>
        ) : null}
        {canRemove ? (
          <Pressable onPress={onRemove} disabled={busy} accessibilityRole="button" className="gg-btn-secondary">
            <Text className="shrink text-center text-button text-error">Remove from group</Text>
          </Pressable>
        ) : null}
        <Pressable onPress={onClose} accessibilityRole="button" className="min-h-11 items-center justify-center">
          <Text className="text-body font-medium text-text-primary underline">Done</Text>
        </Pressable>
      </View>
    </Sheet>
  );
}

/** The invite as a QR code: black on white in both themes, so it always scans. */
function InviteQr({ link, size = 200 }: { link: string; size?: number }) {
  let path: string | null = null;
  let extent = 0;
  try {
    const matrix = encodeQr(link, { ecl: "L" });
    extent = matrix.size + QUIET_ZONE * 2;
    path = qrPath(matrix, QUIET_ZONE);
  } catch {
    path = null;
  }
  if (!path) return null;
  return (
    <View className="items-center justify-center rounded-card bg-slip-paper p-2" accessible accessibilityLabel="Invite QR code">
      <Svg width={size} height={size} viewBox={`0 0 ${extent} ${extent}`}>
        <Rect x={0} y={0} width={extent} height={extent} fill={claimSlip.paper} />
        <Path d={path} fill={claimSlip.ink} />
      </Svg>
    </View>
  );
}

/** The app's own link for an invite token: the scheme in a build, Expo Go's address in development. */
export function inviteUrl(token: string): string {
  return inviteLink(Linking.createURL("/"), token);
}

/**
 * Share the invite: the phone's share sheet, the link to copy, and a QR
 * code for someone standing beside you. The token is GRIDGO's, sent once at
 * create and held on this phone.
 */
export function InviteSheet({
  open,
  onClose,
  group,
  token,
}: {
  open: boolean;
  onClose: () => void;
  group: api.ExpressGroup;
  token: string | null;
}) {
  const colors = useThemeColors();
  const [copied, setCopied] = useState<"copied" | "failed" | null>(null);
  const link = token ? inviteUrl(token) : null;
  const message = link
    ? inviteMessage({ hostName: group.host.name, link, closesAt: group.closesAt, mode: group.fulfillmentMode, downloadUrl: APP_UPDATE_SOURCE.downloadUrl })
    : null;

  const share = async () => {
    if (!message) return;
    try {
      await Share.share({ message });
    } catch {
      // The sheet was dismissed or is not available; Copy is right there.
    }
  };
  const copy = async () => {
    if (!link) return;
    setCopied((await copyText(link)) ? "copied" : "failed");
  };

  return (
    <Sheet open={open} onClose={onClose} title="Invite your group" subtitle="They need the GRIDGO app. The link opens it on this group." maxHeightRatio={0.9}>
      <View className="items-center gap-4 px-4 pb-2 pt-3">
        {link ? (
          <>
            <InviteQr link={link} />
            <Text className="text-center text-caption text-text-muted">Scan with the phone camera</Text>
            <Pressable onPress={() => void share()} accessibilityRole="button" className="gg-btn-primary w-full">
              <Share2 size={18} color={colors.actionYellowOn} strokeWidth={2} aria-hidden />
              <Text className="text-button text-action-yellow-on">Share invite</Text>
            </Pressable>
            <Pressable onPress={() => void copy()} accessibilityRole="button" className="gg-btn-secondary w-full">
              {copied === "copied" ? (
                <Check size={18} color={colors.success} strokeWidth={2.5} aria-hidden />
              ) : (
                <Copy size={18} color={colors.textPrimary} strokeWidth={2} aria-hidden />
              )}
              <Text className="text-button text-text-primary">{copied === "copied" ? "Link copied" : "Copy link"}</Text>
            </Pressable>
            {copied === "failed" ? <Text className="text-caption text-error">Copy did not work. Use Share instead.</Text> : null}
          </>
        ) : (
          <View className="items-center gap-2 py-4">
            <Link2 size={28} color={colors.textMuted} strokeWidth={1.5} aria-hidden />
            <Text className="text-center text-body text-text-secondary">
              This invite was made on another phone. Share it from there.
            </Text>
          </View>
        )}
      </View>
    </Sheet>
  );
}

/** The white invite row on the group screen: QR, link and Share live in its sheet. */
export function InviteRow({ onPress, people }: { onPress: () => void; people: number }) {
  const colors = useThemeColors();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel="Invite people. Share a link or show a QR code"
      className="min-h-14 flex-row items-center gap-3 rounded-card border border-outline bg-surface px-4 py-3"
      style={({ pressed }) => (pressed ? { opacity: 0.7 } : undefined)}
    >
      <QrCode size={20} color={colors.textPrimary} strokeWidth={2} aria-hidden />
      <View className="min-w-0 flex-1">
        <Text className="text-body font-bold text-text-primary">Invite people</Text>
        <Text className="text-caption text-text-secondary">
          {people <= 1 ? "Share a link or show the QR code" : "Share the link again, or show the QR code"}
        </Text>
      </View>
      <Users size={18} color={colors.textMuted} strokeWidth={2} aria-hidden />
    </Pressable>
  );
}

/** Placed → Delivered, the same stops for everyone. The current stop is the one yellow. */
export function GroupRail({ index, mode }: { index: number; mode: string }) {
  const stops = trackingStops(mode);
  return (
    <View className="gap-2" accessible accessibilityLabel={`Step ${index + 1} of ${stops.length}: ${stops[index]}`}>
      <View className="flex-row gap-1">
        {stops.map((stop, stopIndex) => (
          <View
            key={stop}
            className={
              stopIndex === index ? "h-1.5 flex-1 rounded-pill bg-action-yellow" : stopIndex < index ? "h-1.5 flex-1 rounded-pill bg-accent" : "h-1.5 flex-1 rounded-pill bg-surface-variant"
            }
          />
        ))}
      </View>
      <View className="flex-row flex-wrap justify-between gap-x-3">
        <Text className={index === 0 ? "text-caption font-bold text-text-primary" : "text-caption text-text-muted"}>{stops[0]}</Text>
        {index > 0 && index < stops.length - 1 ? <Text className="text-caption font-bold text-text-primary">{stops[index]}</Text> : null}
        <Text className={index === stops.length - 1 ? "text-caption font-bold text-text-primary" : "text-caption text-text-muted"}>
          {stops[stops.length - 1]}
        </Text>
      </View>
    </View>
  );
}

/** A six-digit handover code, host only. */
export function GroupCodeCard({ code, kind, place = null }: { code: string; kind: "pickup" | "delivery"; place?: string | null }) {
  const shown = /^\d{6}$/.test(code) ? `${code.slice(0, 3)} ${code.slice(3)}` : code;
  return (
    <View className="gg-card items-center gap-1" accessible accessibilityLabel={`${kind === "pickup" ? "Pickup" : "Delivery"} code ${code.split("").join(" ")}`}>
      <Text className="text-body text-text-secondary">{kind === "pickup" ? "Your pickup code" : "Your delivery code"}</Text>
      <Text className="w-full text-center font-bold text-text-primary" numberOfLines={1} adjustsFontSizeToFit style={{ fontSize: 44, lineHeight: 52, letterSpacing: 4 }}>
        {shown}
      </Text>
      <Text className="text-center text-caption text-text-muted">
        {kind === "pickup"
          ? `Show it at ${place ?? "the shop (see Order and payment details)"}. Only you can see it.`
          : "Give it to the rider at the door. Your backup receiver needs it too. Only you can see it."}
      </Text>
    </View>
  );
}

/** "Arrives about 2:40 PM" — the rider's own estimate, never a promise. */
export function arrivalLine(at: string | null | undefined, now: number): string | null {
  if (!at) return null;
  const time = clockTime(at);
  if (!time || Date.parse(at) < now - 10 * 60_000) return null;
  return `The rider expects to arrive about ${time}.`;
}
