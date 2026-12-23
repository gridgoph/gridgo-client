import { CalendarClock, UsersRound } from "lucide-react-native";
import type { ReactNode } from "react";
import { Text, View } from "react-native";

import { TicketPaper } from "@/components/TicketPaper";
import { useThemeColors } from "@/hooks/useTheme";
import { formatPhp } from "@/lib/api";
import { claimCopy, endDay, slotsLine, type ClaimOffer } from "@/lib/promotions";

/**
 * A launch offer not yet claimed, on the same tear-off paper as a wallet
 * voucher — so what the client redeems is visibly the ticket that lands in
 * their wallet.
 *
 * The stub is the figure. The body says what it is and the two facts that
 * decide whether to act now: when it ends and, for the Founding 30, how many
 * are left. Monochrome; the only yellow is the Redeem button beside it.
 */
export function OfferTicket({
  offer,
  /** What is behind the ticket, so the notches read as bites out of it. */
  notchColor,
  /** False once it is claimed or gone: a count of what is left no longer concerns this client. */
  showSlots = true,
}: {
  offer: ClaimOffer;
  notchColor: string;
  showSlots?: boolean;
}) {
  const slots = offer.kind === "founding" && showSlots;
  const colors = useThemeColors();
  const copy = claimCopy(offer);
  const from = offer.kind === "friend_pass" && offer.founderName ? `From ${offer.founderName}` : null;

  return (
    <View
      className="overflow-hidden rounded-card border border-outline bg-surface"
      accessible
      accessibilityLabel={[
        `${copy.name}: ${formatPhp(offer.amountMinor)} off your whole order, once.`,
        from ? `${from}.` : null,
        `Ends ${endDay(offer.endsAt)}.`,
        slots ? `${slotsLine(offer.slotsLeft)}.` : null,
      ]
        .filter(Boolean)
        .join(" ")}
      testID={`offer-ticket-${offer.kind}`}
    >
      <TicketPaper amount={copy.stub} unit="off" notchColor={notchColor}>
        <View className="gap-0.5">
          <Text className="text-body-lg font-bold text-text-primary">{copy.name}</Text>
          <Text className="text-caption text-text-secondary">{from ?? "Whole order, once"}</Text>
        </View>
        <View className="gap-1">
          <Fact icon={<CalendarClock size={14} color={colors.textMuted} strokeWidth={2} />} text={`Ends ${endDay(offer.endsAt)}`} />
          {slots ? (
            <Fact icon={<UsersRound size={14} color={colors.textMuted} strokeWidth={2} />} text={slotsLine(offer.slotsLeft)} strong />
          ) : null}
        </View>
      </TicketPaper>
    </View>
  );
}

function Fact({ icon, text, strong = false }: { icon: ReactNode; text: string; strong?: boolean }) {
  return (
    <View className="flex-row items-center gap-1.5">
      <View aria-hidden>{icon}</View>
      <Text className={strong ? "shrink text-caption font-medium text-text-primary" : "shrink text-caption text-text-secondary"}>{text}</Text>
    </View>
  );
}
