import { Stack } from "expo-router";
import { usePreventRemove } from "expo-router/react-navigation";
import { useRef, useState } from "react";
import { Text, useWindowDimensions, View } from "react-native";
import { useServiceOrder } from "@/hooks/useServiceOrder";
import type { PlatformSettings } from "@/lib/api";
import { apiErrorCode } from "@/lib/whoPrints";
import { userFacingError } from "@/lib/copy";
import { liveGeneration } from "@/lib/live";
import type { Timing } from "@/lib/oneOrder";
import type { Filters, Printer } from "@/lib/onePrinter";
import { submission, type Detail } from "@/lib/oneRequest";
import { dateWords, orderFlowOn } from "@/lib/serviceOrder";
import { serviceHeaderRight } from "@/components/orderFlow/ServiceHeaderActions";
import { BigNotice, BigOrder } from "@/components/orderFlow/BigOrder";
import { ShopMap } from "@/components/orderFlow/ShopMap";
import { Payment } from "@/components/orderFlow/Payment";
import { ExpressHeaderTitle, ExpressPill } from "@/components/express/ExpressChrome";
import { OrderStart } from "./Start";
import { ServicePill } from "./Preview";
import { PrinterStep, type Destination } from "./Printer";
import type { Start } from "./Services";

export function Order({ settings, start }: { settings: PlatformSettings; start: Start }) {
  const flow = useServiceOrder(start.category, settings, undefined, true);
  const { job, step, deal } = flow;
  const [choice, choose] = useState<Timing>();
  const timing = choice ?? { mode: "now" as const };
  const { width, fontScale } = useWindowDimensions();
  const compact = width / fontScale < 360;
  const [focus, focusWhen] = useState(false);
  const [destination, prefer] = useState<Destination>("pickup");
  const [filters, update] = useState<Filters>({ place: null, verifiedOnly: false });
  const [detail, show] = useState<Detail>();
  const [busy, wait] = useState(false);
  const lock = useRef(false);
  const last = useRef<ReturnType<typeof submission> | null>(null);
  const [owner] = useState(liveGeneration);
  usePreventRemove(!detail && step !== "services" && !flow.placed && !deal, () => {
    if (!lock.current) flow.back();
  });

  async function send(shop: Printer, changed: () => void) {
    if (!job || lock.current || owner !== liveGeneration()) return;
    lock.current = true;
    wait(true);
    flow.setError("");
    try {
      if (!last.current || last.current.selectionToken !== shop.selectionToken)
        last.current = submission(job, timing, filters, shop);
      const answer = await last.current.run();
      if (owner === liveGeneration()) show(answer);
    } catch (error) {
      if (owner !== liveGeneration()) return;
      if (apiErrorCode(error) === "order_flow_changed") {
        last.current = null;
        changed();
        return;
      }
      flow.setError(userFacingError(error, "Couldn’t confirm your request. Check your connection and try again."));
    } finally {
      lock.current = false;
      wait(false);
    }
  }

  if (detail) return (
    <View className="flex-1 gap-3 bg-canvas p-4">
      <Stack.Screen options={{ title: "Order request" }} />
      <Text className="text-h2 text-text-primary">{detail.request.shop.name}</Text>
      <Text className="text-body text-text-primary">Waiting for the shop to accept. Nothing is charged yet.</Text>
    </View>
  );
  if (job && step === "big") return <BigOrder flow={flow} job={job} initialDate={choice?.mode === "dated" ? choice.date : undefined} />;
  if (job && deal && step === "payment") return <Payment flow={flow} deal={deal} />;
  if (job && step === "map" && deal) return <ShopMap flow={flow} job={job} />;
  if (job && step === "map") return (
    <>
      <Stack.Screen options={{ title: "Who prints it?", headerTitle: ExpressHeaderTitle, headerRight: () => (
        <View className="flex-row items-center">
          {!compact && (timing.mode === "now" ? <ExpressPill /> : <ServicePill title={dateWords(timing.date)} />)}
          {serviceHeaderRight()}
        </View>
      ) }} />
      {compact && <View className="items-end bg-canvas px-4 pt-1">
        {timing.mode === "now" ? <ExpressPill /> : <ServicePill title={dateWords(timing.date)} />}
      </View>}
      <PrinterStep clearError={() => flow.setError("")} job={job} timing={timing} filters={filters} update={update} destination={destination} prefer={prefer}
        send={send} busy={busy} error={flow.error}
        admin={hit => {
          if (settings.bigOrders?.enabled && orderFlowOn(settings)) flow.setTrigger(hit);
          else flow.setError("This quantity needs GRIDGO review. Try a smaller quantity.");
        }}
        fallback={date => {
          choose({ mode: "dated", date });
          focusWhen(true);
          flow.go("preview");
        }} />
      {flow.trigger && <BigNotice flow={flow} hit={flow.trigger} />}
    </>
  );
  return <OrderStart flow={flow} start={start} timing={choice} choose={choose} focusWhen={focus}
    proceed={() => { focusWhen(false); flow.go("map"); }} />;
}
