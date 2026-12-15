import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { listAddresses, type ClientAddress } from "@/lib/api";
import { userFacingError } from "@/lib/copy";
import { quoteFor, quoteQueue, type Destination, type Quote } from "@/lib/onePay";
import type { Agreement } from "@/lib/oneRequest";

type QuoteRead = {
  key: string;
  context: string;
  messages: number;
  data?: Quote;
  reviewId?: string;
  error?: string;
};

// Message replies advance the version and rotate the quote ID. A review can
// survive that rotation only if every quoted term is unchanged.
function terms(quote: Quote) {
  return JSON.stringify({ ...quote, quoteId: undefined });
}

export function usePayQuote(deal: Agreement, mode: Destination) {
  const [places, set] = useState<ClientAddress[]>([]);
  const [selected, choose] = useState("");
  const [addressFailure, warn] = useState<number | null>(null);
  const [attempt, retry] = useState(0);
  const [result, show] = useState<QuoteRead>();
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
  const events = deal.events.filter(event => event.kind !== "message");
  const messages = deal.events.length - events.length;
  const context = JSON.stringify([{ ...deal, version: undefined, events }, mode, delivery && address?.id, delivery && address?.version, attempt]);
  const key = JSON.stringify([context, deal.version]);
  const payload = body && JSON.stringify(body);
  useEffect(() => {
    if (!payload) return;
    let active = true;
    void getQuote(JSON.parse(payload)).then(data => {
      if (data.fulfillmentMode !== mode || !data.payment || !Number.isSafeInteger(data.payment.totalMinor) ||
        !Number.isSafeInteger(data.payment.clientItemSubtotalMinor) || !Number.isSafeInteger(data.payment.deliveryFeeMinor)) throw new Error();
      if (active) show(previous => {
        const unchanged = previous?.context === context && messages > previous.messages &&
          previous.data && terms(previous.data) === terms(data);
        return {
          key, context, messages, data,
          reviewId: unchanged ? previous.reviewId : deal.version + ":" + data.quoteId,
        };
      });
    }).catch(error => {
      if (active) show({ key, context, messages, error: userFacingError(error, "Couldn’t confirm your total. Try again.") });
    });
    return () => { active = false; };
  }, [getQuote, key, mode, payload, context, messages, deal.version]);
  const current = result?.key === key;
  const visible = !addressError && result?.context === context && (current || messages > result.messages);
  return {
    address, places, choose: (id: string) => { choose(id); show(undefined); },
    quote: visible ? result.data : undefined,
    reviewId: visible ? result.reviewId : undefined,
    checking: !current,
    error: addressError || (current && result.error) || "",
    retry: () => retry(n => n + 1),
  };
}
