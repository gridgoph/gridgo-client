import { useState, type ReactNode } from "react";
import { Text, View } from "react-native";

/** The QR's box, and the card's padding and gap around it (`p-3`, `gap-3`). */
export const QR_BOX_WIDTH = 104;
const CARD_PADDING = 12;
const CARD_GAP = 12;

/** Room the amount has beside the QR in a card `cardWidth` wide. */
export function amountRoomBesideQr(cardWidth: number): number {
  return cardWidth - CARD_PADDING * 2 - QR_BOX_WIDTH - CARD_GAP;
}

/**
 * GRIDGO's QR with the amount to pay beside it.
 *
 * An amount is never cut or broken: at 320 wide and text 2.0 "₱43.50" broke
 * after "₱43.5", and a one-line amount that scales to fit only scales on a
 * phone (a browser ends it in "…"). So the amount keeps its size and its one
 * line, and when it does not fit beside the QR the words move under the QR,
 * where they have the card's whole width (dev-client-layout-20261218).
 */
export function QrAmountCard({ qr, amount, children }: { qr: ReactNode; amount: string; children?: ReactNode }) {
  const [card, setCard] = useState(0);
  const [natural, setNatural] = useState(0);
  const stacked = card > 0 && natural > 0 && natural > amountRoomBesideQr(card);
  return (
    <View
      testID="qr-amount-card"
      className={stacked ? "gap-3 rounded-card bg-surface-variant p-3" : "flex-row gap-3 rounded-card bg-surface-variant p-3"}
      onLayout={(event) => setCard(Math.floor(event.nativeEvent.layout.width))}
    >
      {qr}
      <View className={stacked ? "gap-0.5" : "min-w-0 flex-1 gap-0.5"}>
        <Text className="text-caption text-text-secondary">Pay GRIDGO</Text>
        <Text className="text-h2 font-bold text-text-primary">{amount}</Text>
        {children}
      </View>
      {/*
        Unconstrained copy, never seen: its width is what the amount needs on one line. The
        zero-size clip keeps its box out of the layout.
      */}
      <View pointerEvents="none" aria-hidden style={{ position: "absolute", left: 0, top: 0, width: 0, height: 0, overflow: "hidden" }}>
        <View style={{ position: "absolute", left: 0, top: 0, width: 2000, opacity: 0, alignItems: "flex-start" }}>
          <Text
            testID="qr-amount-measure"
            className="text-h2 font-bold text-text-primary"
            onLayout={(event) => setNatural(Math.ceil(event.nativeEvent.layout.width))}
          >
            {amount}
          </Text>
        </View>
      </View>
    </View>
  );
}
