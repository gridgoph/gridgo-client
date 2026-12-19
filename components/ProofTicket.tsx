import { useState, type ReactNode } from "react";
import { View, type LayoutChangeEvent } from "react-native";

import { proofTicket } from "@/constants/theme";
import { useThemeColors, useThemeName } from "@/hooks/useTheme";

/** Space outside the ticket corners where the four printer's crop marks sit. */
const CROP_INSET = 8;
const CROP_SIZE = 7;
/** Default horizontal padding inside the ticket body. */
export const PROOF_TICKET_PADDING_X = 16;
/** Notch diameter punched into both edges of the tear line. */
const NOTCH_SIZE = 14;
/** Target centre-to-centre distance between tear dots, in dp. */
const TEAR_PITCH = 9;
const DEFAULT_DOT_COUNT = 28;

export type ProofTicketPalette = (typeof proofTicket)["light"] | (typeof proofTicket)["dark"];

/** Theme-aware colours for a Proof ticket, paired with the surrounding canvas notch colour. */
export function useProofTicketColors(): ProofTicketPalette & { notch: string } {
  const theme = useThemeName();
  const colors = useThemeColors();
  return { ...proofTicket[theme], notch: colors.canvas };
}

/**
 * The "Proof" job ticket: one high-contrast plate per screen framed by four
 * printer's crop marks. In Light it is plate-black on paper; in Dark it turns
 * into a white sheet on black so it stays the single unmistakable anchor on
 * the page without adding shadows, blur or heavy overdraw.
 */
export function ProofTicket({
  children,
  testID,
  compact = false,
}: {
  children: ReactNode;
  testID?: string;
  /** Tighter vertical padding for docked bars (e.g. Checkout). */
  compact?: boolean;
}) {
  const ticket = useProofTicketColors();
  const mark = {
    position: "absolute" as const,
    width: CROP_SIZE,
    height: CROP_SIZE,
    borderColor: ticket.cropMark,
  };

  return (
    <View testID={testID} style={{ padding: CROP_INSET }}>
      {/* Four corner crop marks, hidden from screen readers. */}
      <View pointerEvents="none" aria-hidden style={{ position: "absolute", inset: 0 }}>
        <View
          testID="proof-crop-tl"
          style={[mark, { top: 0, left: 0, borderRightWidth: 1, borderBottomWidth: 1 }]}
        />
        <View
          testID="proof-crop-tr"
          style={[mark, { top: 0, right: 0, borderLeftWidth: 1, borderBottomWidth: 1 }]}
        />
        <View
          testID="proof-crop-bl"
          style={[mark, { bottom: 0, left: 0, borderRightWidth: 1, borderTopWidth: 1 }]}
        />
        <View
          testID="proof-crop-br"
          style={[mark, { bottom: 0, right: 0, borderLeftWidth: 1, borderTopWidth: 1 }]}
        />
      </View>

      <View
        testID={testID ? `${testID}-surface` : "proof-ticket-surface"}
        style={{
          backgroundColor: ticket.surface,
          borderRadius: 6,
          paddingHorizontal: PROOF_TICKET_PADDING_X,
          paddingVertical: compact ? 12 : 16,
          overflow: "hidden",
        }}
      >
        {children}
      </View>
    </View>
  );
}

/**
 * Perforated tear line across a `ProofTicket`.
 *
 * Drawn as explicit dot views rather than a single-edge `borderStyle: "dashed"`
 * so Android, iOS and web render identical crisp perforations at every width.
 */
export function ProofTearLine({
  notchColor,
  spacing = 12,
}: {
  /** Override when the ticket sits on a surface other than `colors.canvas`. */
  notchColor?: string;
  /** Vertical margin above and below the tear line. */
  spacing?: number;
}) {
  const ticket = useProofTicketColors();
  const [trackWidth, setTrackWidth] = useState(0);
  const dotCount =
    trackWidth > 0
      ? Math.max(10, Math.min(48, Math.floor(trackWidth / TEAR_PITCH)))
      : DEFAULT_DOT_COUNT;
  const punch = notchColor ?? ticket.notch;

  const onTrackLayout = (event: LayoutChangeEvent) => {
    const next = Math.round(event.nativeEvent.layout.width);
    if (next > 0 && next !== trackWidth) setTrackWidth(next);
  };

  return (
    <View
      aria-hidden
      testID="proof-tear-line"
      style={{
        marginHorizontal: -PROOF_TICKET_PADDING_X,
        marginVertical: spacing,
        height: NOTCH_SIZE,
        flexDirection: "row",
        alignItems: "center",
      }}
    >
      <View
        style={{
          width: NOTCH_SIZE,
          height: NOTCH_SIZE,
          borderRadius: NOTCH_SIZE / 2,
          marginLeft: -(NOTCH_SIZE / 2),
          backgroundColor: punch,
        }}
      />
      <View
        onLayout={onTrackLayout}
        style={{
          flex: 1,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          paddingHorizontal: 6,
          overflow: "hidden",
        }}
      >
        {Array.from({ length: dotCount }, (_, index) => (
          <View
            key={index}
            style={{
              width: 3,
              height: 1.5,
              borderRadius: 1,
              backgroundColor: ticket.tearDot,
            }}
          />
        ))}
      </View>
      <View
        style={{
          width: NOTCH_SIZE,
          height: NOTCH_SIZE,
          borderRadius: NOTCH_SIZE / 2,
          marginRight: -(NOTCH_SIZE / 2),
          backgroundColor: punch,
        }}
      />
    </View>
  );
}

/** Small status spot used beside a ticket's headline (yellow on black, ink on white). */
export function ProofSpot({ color }: { color?: string }) {
  const ticket = useProofTicketColors();
  return (
    <View
      aria-hidden
      style={{
        width: 8,
        height: 8,
        borderRadius: 4,
        backgroundColor: color ?? ticket.spot,
      }}
    />
  );
}
