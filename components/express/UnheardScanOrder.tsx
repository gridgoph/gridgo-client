import { useEffect, useRef, useState } from "react";
import { Text, View } from "react-native";

import { PrimaryButton } from "@/components/PrimaryButton";
import { SecondaryButton } from "@/components/SecondaryButton";
import { formatPhp } from "@/lib/api";
import { RECONCILE_DELAYS_MS } from "@/lib/checkoutReconcile";
import {
  discardScanCopyOrder,
  lookUpScanCopyOrder,
  resendScanCopyOrder,
  unheardScanCopyOrder,
  type ScanCopyAttempt,
} from "@/lib/scanCopyAttempt";
import { liveGeneration } from "@/lib/live";
import { expressFlow } from "@/store/express";

type Props = {
  attempt: ScanCopyAttempt;
  /** The form still shows that order, with its receipt, rights and preview tick in place. */
  unchanged: boolean;
  onPlaced: (orderId: string) => void;
  /** No longer unknown: discarded (null), or refused by GRIDGO (its answer). */
  onSettled: (failure: unknown) => void;
  /** Sent again, and still no answer. */
  onUnheard: () => void;
};

/**
 * Takes the place of Place order while an earlier Scan and copy order is
 * unknown. On its own it only looks for that order. Sending it again and
 * letting it go are the client's two choices.
 */
export function UnheardScanOrder({ attempt, unchanged, onPlaced, onSettled, onUnheard }: Props) {
  const { expectedTotalMinor: total, sheets, payment } = attempt.body;
  const [looked, setLooked] = useState(false);
  const [busy, setBusy] = useState<"send" | "discard" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const acting = useRef(false);
  const mounted = useRef(true);
  const placed = useRef(onPlaced);
  useEffect(() => { placed.current = onPlaced; });
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  useEffect(() => {
    let live = true;
    const flow = expressFlow();
    const here = () => live && !acting.current && expressFlow() === flow && liveGeneration() === attempt.owner;
    const look = async () => {
      for (const delay of RECONCILE_DELAYS_MS) {
        if (delay) await new Promise((resolve) => setTimeout(resolve, delay));
        if (!here()) return;
        const orderId = await lookUpScanCopyOrder(attempt).catch(() => null);
        if (!here()) return;
        if (orderId) return placed.current(orderId);
        setLooked(true);
      }
    };
    void look();
    return () => { live = false; };
  }, [attempt]);

  const act = async (what: "send" | "discard") => {
    if (acting.current || (what === "send" && !unchanged)) return;
    acting.current = true;
    const flow = expressFlow();
    // The client may have left, or changed account, by the time GRIDGO answers.
    const here = () => mounted.current && expressFlow() === flow && liveGeneration() === attempt.owner;
    setBusy(what);
    setError(null);
    try {
      if (what === "send" && unheardScanCopyOrder() === attempt) {
        const sent = await resendScanCopyOrder(attempt);
        if (here()) onPlaced(sent);
        return;
      }
      const orderId = await lookUpScanCopyOrder(attempt).catch(() => undefined);
      if (!here()) return;
      if (orderId) onPlaced(orderId);
      else if (orderId === undefined) setError("GRIDGO could not check for that order. Check your connection and try again.");
      else {
        discardScanCopyOrder(attempt);
        onSettled(null);
      }
    } catch (failure) {
      if (!here()) return;
      if (unheardScanCopyOrder()) onUnheard();
      else onSettled(failure);
    } finally {
      acting.current = false;
      setBusy(null);
    }
  };

  return (
    <View className="gap-2" testID="unheard-scan-order">
      <Text className="text-body font-medium text-text-primary" accessibilityRole="alert">
        {looked
          ? `We could not confirm your order${total == null ? "" : ` for ${formatPhp(total)}`}.`
          : "GRIDGO is taking longer than usual. Checking whether your order went through…"}
      </Text>
      {looked ? (
        <>
          <Text className="text-caption text-text-secondary">
            {`${sheets} ${sheets === 1 ? "sheet" : "sheets"}${payment ? ` · receipt ${payment.reference}` : ""}. ${
              unchanged
                ? "Sending it again never places it twice."
                : "Your order or receipt is different now, so that one can’t be sent again from here."
            }`}
          </Text>
          {error ? <Text className="text-caption text-error" accessibilityRole="alert">{error}</Text> : null}
          <PrimaryButton label={busy === "send" ? "Sending…" : "Send that order again"} busy={busy === "send"} disabled={!unchanged || busy != null} onPress={() => void act("send")} />
          <SecondaryButton label={busy === "discard" ? "Checking…" : "Discard it and review the new one"} disabled={busy != null} onPress={() => void act("discard")} />
        </>
      ) : null}
    </View>
  );
}
