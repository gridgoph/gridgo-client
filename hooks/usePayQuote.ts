import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { listAddresses, type ClientAddress } from "@/lib/api";
import { userFacingError } from "@/lib/copy";
import { quoteFor, quoteQueue, type Destination, type Quote } from "@/lib/onePay";
import type { Agreement } from "@/lib/oneRequest";

export function usePayQuote(deal: Agreement, mode: Destination) {
  const [places, set] = useState<ClientAddress[]>([]);
  const [selected, choose] = useState("");
  const [addressFailure, warn] = useState<number | null>(null);
  const [attempt, retry] = useState(0);
  const [result, show] = useState<{ key: string; data?: Quote; error?: string }>();
  const getQuote = useMemo(() => quoteQueue(deal.id), [deal.id]);
  const delivery = mode === "delivery";
  useFocusEffect(useCallback(() => {
    if (!delivery) return;
    let active = true;
    void listAddresses().then(rows => {
      if (active) { set(rows); warn(null); }
    }).catch(() => { if (active) warn(attempt); });
    return () => { active = false; };
  }, [delivery, attempt]));
  const addressError = delivery && addressFailure === attempt ? "Couldn’t load your saved places." : "";
  const address = places.find(p => p.id === selected) ?? places.find(p => p.isDefault) ?? places[0];
  const body = quoteFor(deal, mode, address?.id);
  const key = JSON.stringify([body, delivery && address?.version, attempt]);
  const payload = body && JSON.stringify(body);
  useEffect(() => {
    if (!payload) return;
    let active = true;
    void getQuote(JSON.parse(payload)).then(data => {
      if (data.fulfillmentMode !== mode || !data.payment || !Number.isSafeInteger(data.payment.totalMinor) ||
        !Number.isSafeInteger(data.payment.clientItemSubtotalMinor) || !Number.isSafeInteger(data.payment.deliveryFeeMinor)) throw new Error();
      if (active) show({ key, data });
    }).catch(error => {
      if (active) show({ key, error: userFacingError(error, "Couldn’t confirm your total. Try again.") });
    });
    return () => { active = false; };
  }, [getQuote, key, mode, payload]);
  const current = result?.key === key;
  return {
    address, places, choose: (id: string) => { choose(id); show(undefined); }, quote: current && !addressError ? result.data : undefined,
    error: addressError || (current && result.error) || "",
    retry: () => retry(n => n + 1),
  };
}
