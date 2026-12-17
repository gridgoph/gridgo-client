import { Redirect, Stack, useRouter } from "expo-router";
import { Send } from "lucide-react-native";
import { rememberOrder } from "@/store/oneOrders";
import { useEffect, useRef, useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { FormScreen } from "@/components/FormScreen";
import { Action, Bar, ErrorLine, Steps } from "@/components/orderFlow/Common";
import { RequestEnd } from "@/components/orderFlow/RequestEntry";
import { useOneRequest } from "@/hooks/useOneRequest";
import { useThemeColors } from "@/hooks/useTheme";
import { messageLine, openPrice, type Detail } from "@/lib/oneRequest";
import { pinPesos } from "@/lib/printerMap";
import { pesosToMinor } from "@/lib/quoteRequests";
import { dateWords } from "@/lib/serviceOrder";
import { sizeLabel } from "@/lib/oneOrder";
import type { PlatformSettings } from "@/lib/api";
import type { Destination, Method, Placed } from "@/lib/onePay";
import { Pay } from "./Pay";
import { Label } from "./Controls";
import { PLAIN_HEADER } from "./header";

export function Request({ id, initial, next, settings, preferred, gone: onGone }: { gone?: () => void; settings: PlatformSettings; preferred: Destination; id: string; initial?: Detail; next: (detail: Detail) => void }) {
  const { detail, gone, error, timer, elapsed, answer, busy, refresh } = useOneRequest(id, initial);
  const router = useRouter();
  const c = useThemeColors();
  const [text, type] = useState("");
  const [counter, edit] = useState("");
  const [amount, enter] = useState("");
  const [cancelVersion, askToCancel] = useState<number>();
  const [submitted, setSubmitted] = useState<Method>();
  const [placed, setPlaced] = useState<Placed>();
  const orderId = placed?.orderId ?? detail?.deal.orderId;
  useEffect(() => {
    if (orderId) rememberOrder(orderId, id);
  }, [id, orderId]);
  const ended = useRef(onGone);
  useEffect(() => { ended.current = onGone; });
  useEffect(() => { if (gone) ended.current?.(); }, [gone]);
  if (gone) return <RequestEnd title="Request unavailable." />;
  const title = <Stack.Screen options={{ title: "Order request", ...PLAIN_HEADER }} />;
  const failure = <ErrorLine text={error} retry={refresh} />;
  if (!detail) return <FormScreen>{title}{failure}{!error && <Text className="gg-page text-body text-text-secondary">Checking request…</Text>}</FormScreen>;
  const { deal, request: { job, shop } } = detail;
  if (orderId) {
    const express = placed?.express ?? deal.mode === "now";
    return <Redirect href={{
      pathname: express ? "/express/order/[id]" : "/order/[id]",
      params: { id: orderId, ...(express && submitted === "qr" ? { receipt: "1" } : {}) },
    }} />;
  }
  const cancelled = deal.status === "cancelled";
  if (cancelled || deal.status === "declined" || deal.status === "expired") return (
    <FormScreen contentContainerStyle={{ padding: 18, gap: 16 }}>
      {title}
      <Text className="text-h2 text-text-primary">{cancelled ? "Request cancelled" : deal.status === "declined" ? "The shop declined" : "Request expired"}</Text>
      <Text className="text-body text-text-secondary">Nothing was charged.</Text>
      {cancelled ? <Action title="Go home" onPress={() => router.dismissTo("/(tabs)/home")} /> :
        <Action title="See the next best shop" onPress={() => next(detail)} />}
    </FormScreen>
  );
  const offer = openPrice(deal);
  const minor = pesosToMinor(amount);
  const canCounter = !!minor && !!offer && minor < offer.totalMinor;
  const disabled = busy || elapsed;
  const openCancel = () => askToCancel(deal.version);
  const cancelDialog = (
    <ConfirmDialog
      visible={!disabled && cancelVersion === deal.version}
      question="Cancel this request?"
      body="You can’t reopen this request. Nothing was charged."
      confirmLabel="Cancel request"
      cancelLabel="Keep request"
      tone="destructive"
      onCancel={() => askToCancel(undefined)}
      onConfirm={() => {
        askToCancel(undefined);
        void answer({ action: "cancel" });
      }}
    />
  );
  const messageBox = (locked: boolean) => (
    <View className="flex-row items-center rounded-pill border border-outline px-3">
      <TextInput value={text} onChangeText={type} editable={!locked} placeholder={"Message " + shop.name + "…"}
        accessibilityLabel={"Message " + shop.name} placeholderTextColor={c.textMuted} className="min-h-12 flex-1 py-3 text-body text-text-primary" />
      <Pressable accessibilityLabel="Send message" accessibilityRole="button" disabled={locked || !text.trim()} className="gg-touch items-center justify-center"
        onPress={async () => { if (await answer({ action: "message", text: text.trim() })) type(current => current === text ? "" : current); }}>
        <Send color={c.textPrimary} size={18} />
      </Pressable>
    </View>
  );
  if (deal.status === "agreed") return (
    <>
      <Pay detail={detail} preferred={preferred} settings={settings} busy={disabled} error={error}
        onSubmit={setSubmitted} onPlaced={setPlaced}
        timeLeft={timer?.label} messageBox={messageBox} refresh={refresh} cancel={openCancel} />
      {cancelDialog}
    </>
  );
  return (
    <FormScreen contentContainerStyle={{ padding: 18, gap: 14 }}
      footer={<Bar>
        {failure}
        {busy && <Text className="text-caption text-text-secondary">Sending…</Text>}
        <Pressable accessibilityRole="button" className="gg-btn-secondary" disabled={disabled} onPress={openCancel}>
          <Text className="text-button text-text-primary">Cancel request</Text>
        </Pressable>
      </Bar>}>
      {title}
      <Steps index={2} unified />
      <View className="gap-3 rounded-card bg-surface-variant p-4">
        <View className="flex-row flex-wrap items-center gap-3">
          <View className="h-11 w-11 items-center justify-center rounded-pill bg-surface-high"><Text className="text-body font-bold text-text-primary">{shop.name.slice(0,1)}</Text></View>
          <View className="min-w-28 flex-1">
            <Text className="text-body-lg font-bold text-text-primary">{shop.name}</Text>
            <Text className="text-caption text-text-secondary">{job.service.name}{job.measurement && job.service.measureUnit ? " " + sizeLabel(job.measurement, job.service.measureUnit) : ""} · {deal.mode === "now" ? "Print now" : dateWords(deal.date)}</Text>
          </View>
          {timer && !timer.queued && <Text accessibilityRole="timer" className="text-body font-bold text-rating-ink">{timer.label}</Text>}
        </View>
        {timer && !timer.queued && <View className="h-1.5 overflow-hidden rounded-pill bg-surface-high">
          <View className="h-full bg-action-yellow" style={{ width: (timer.fraction * 100) + "%" as `${number}%` }} />
        </View>}
        {timer?.queued && !offer && <Text className="text-body font-bold text-rating-ink">The shop opens {dateWords(deal.acceptStartsAt, true)}. Its 15 minutes start then.</Text>}
        <Text className="text-body text-text-secondary">
          {elapsed ? "Checking the shop’s latest answer…" :
            offer ? "Your turn. Agree to the shop’s price or send a counteroffer. Nothing is charged yet." :
            "Waiting for the shop to accept. Nothing is charged yet. If they don’t answer in time, GRIDGO suggests the next best shop."}
        </Text>
      </View>
      <Label>{deal.priceMode === "fixed" ? "Messages" : "Discuss price"}</Label>
      {deal.events.map(event => event.kind === "message" ?
        <View key={event.id} className={event.mine ? "max-w-[90%] self-end rounded-card bg-action-yellow px-3 py-2" : "max-w-[90%] self-start rounded-card bg-surface-variant px-3 py-2"}>
          <Text className={event.mine ? "text-body text-action-yellow-on" : "text-body text-text-primary"}>{messageLine(event)}</Text>
        </View> : !!event.note && <Text key={event.id} className="self-start rounded-card bg-surface-variant px-3 py-2 text-body text-text-primary">{event.note}</Text>)}
      {offer && <View className="gap-3 rounded-card border border-action-yellow bg-surface-variant p-3">
        <Text className="text-caption text-text-secondary">Shop’s new price</Text>
        <View className="flex-row flex-wrap items-center gap-2">
          <Text className="text-h2 text-text-primary">{pinPesos(offer.totalMinor)}</Text>
          {!!shop.price && offer.totalMinor < shop.price.totalMinor && <Text className="text-body text-text-secondary line-through">{pinPesos(shop.price.totalMinor)}</Text>}
        </View>
        {!!shop.price && offer.totalMinor > shop.price.totalMinor && (
          <Text className="text-body text-text-primary">{pinPesos(offer.totalMinor - shop.price.totalMinor)} more than before ({pinPesos(shop.price.totalMinor)})</Text>
        )}
        <Text className="text-caption text-text-secondary">Ready {dateWords(offer.readyAt, true)}</Text>
        <View className="flex-row gap-2">
          <View className="flex-1"><Action title="Agree" disabled={disabled} onPress={() => void answer({ action: "accept", offerId: offer.id })} /></View>
          <Pressable accessibilityRole="button" className="gg-btn-secondary flex-1" disabled={disabled} onPress={() => { edit(offer.id); enter(""); }}>
            <Text className="text-button text-text-primary">Counter</Text>
          </Pressable>
        </View>
        {counter === offer.id && <>
          <TextInput accessibilityLabel="Maximum printing price in pesos" keyboardType="decimal-pad" placeholder="Printing price in pesos"
            placeholderTextColor={c.textMuted} value={amount} onChangeText={enter} className="gg-field px-3" />
          {!canCounter && <Text accessibilityLiveRegion="polite" className="text-caption text-text-secondary">
            {minor ? "Type less than " + pinPesos(offer.totalMinor) + ", or tap Agree." : "Enter your counteroffer in pesos."}
          </Text>}
          <Action title="Send counter" disabled={disabled || !canCounter} onPress={() => {
            if (canCounter) void answer({ action: "counter", offerId: offer.id, totalMinor: minor, date: deal.date });
          }} />
        </>}
      </View>}
      {messageBox(disabled)}
      {cancelDialog}
    </FormScreen>
  );
}
