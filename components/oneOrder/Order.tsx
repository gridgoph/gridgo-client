import { Stack } from "expo-router";
import { usePreventRemove } from "expo-router/react-navigation";
import { useEffect, useRef, useState } from "react";
import { Text, useWindowDimensions, View } from "react-native";
import { useServiceOrder } from "@/hooks/useServiceOrder";
import { getFile, type PlatformSettings } from "@/lib/api";
import { artworkCheckFailure } from "@/lib/artworkUpload";
import { ErrorLine } from "@/components/orderFlow/Common";
import { apiErrorCode } from "@/lib/whoPrints";
import { userFacingError } from "@/lib/copy";
import { liveGeneration } from "@/lib/live";
import type { Timing } from "@/lib/oneOrder";
import type { Filters, Printer } from "@/lib/onePrinter";
import { readRequest, submission, type Detail } from "@/lib/oneRequest";
import { dateWords, orderFlowOn } from "@/lib/serviceOrder";
import { serviceHeaderRight } from "@/components/orderFlow/ServiceHeaderActions";
import { BigNotice, BigOrder } from "@/components/orderFlow/BigOrder";
import { ShopMap } from "@/components/orderFlow/ShopMap";
import { Payment } from "@/components/orderFlow/Payment";
import { ExpressHeaderTitle, ExpressPill } from "@/components/express/ExpressChrome";
import { Request } from "./Request";
import { OrderStart } from "./Start";
import { ServicePill } from "./Preview";
import { PrinterStep, type Destination } from "./Printer";
import type { Start } from "./Services";

export function Order({ settings, start, requestId, repeat }: { settings: PlatformSettings; start: Start; requestId?: string; repeat?: string }) {
  const flow = useServiceOrder(start.category, settings, undefined, true);
  const { job, step, deal } = flow;
  const [choice, choose] = useState<Timing>();
  const timing = choice ?? { mode: "now" as const };
  const { width, fontScale } = useWindowDimensions();
  const compact = width / fontScale < 360;
  const [focus, focusWhen] = useState(false);
  const [destination, prefer] = useState<Destination>("pickup");
  const [filters, update] = useState<Filters>({ place: null, verifiedOnly: false });
  const [resuming, resume] = useState(requestId);
  const [detail, show] = useState<Detail>();
  const [busy, wait] = useState(false);
  const lock = useRef(false);
  const last = useRef<ReturnType<typeof submission> | null>(null);
  const [owner] = useState(liveGeneration);
  usePreventRemove(!resuming && !detail && step !== "services" && !flow.placed && !deal, () => {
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

  const [reload, retry] = useState(0);
  const [repeatError, report] = useState("");
  const { restoreJob, go } = flow;
  useEffect(() => {
    if (!repeat || !resuming) return;
    let current = true;
    async function restore(id: string) {
      const { deal, request } = await readRequest(id);
      if (deal.orderId !== repeat) throw new Error();
      const files = await Promise.all(request.job.files.map(async item => {
        const file = await getFile(item.file.fileId).catch(() => null);
        return file?.state === "ready" && file.purpose === "artwork" && !artworkCheckFailure(file.artworkCheck)
          ? { ...item, file } : null;
      }));
      if (!current || owner !== liveGeneration()) return;
      restoreJob({ ...request.job, files: files.filter(file => file !== null), sizeOverrideFileIds: [] });
      go("files");
      resume(undefined);
    }
    void restore(resuming).catch(() => { if (current) report("Couldn’t reopen your files. Try again."); });
    return () => { current = false; };
  }, [repeat, resuming, owner, go, restoreJob, reload]);

  if (repeat && resuming) return <View className="gg-page">
    <Stack.Screen options={{ title: "Your files" }} />
    <ErrorLine text={repeatError} retry={() => retry(n => n + 1)} />
    {!repeatError && <Text className="text-body text-text-primary">Checking your files…</Text>}
  </View>;
  const id = detail?.deal.id ?? resuming;
  if (id) return <Request settings={settings} preferred={destination} key={id} id={id} initial={detail} next={({ request, deal }) => {
    last.current = null;
    flow.restoreJob(request.job);
    choose(deal.mode === "now" ? { mode: "now" } : { mode: "dated", date: request.date });
    update({ ...filters, previousRequestId: deal.id });
    flow.go("map");
    resume(undefined);
    show(undefined);
  }} />;
  if (job && step === "big") return <BigOrder flow={flow} job={job} initialDate={choice?.mode === "dated" ? choice.date : undefined} />;
  if (job && deal && step === "payment") return <Payment flow={flow} deal={deal} />;
  if (job && step === "map" && deal) return <ShopMap flow={flow} job={job} />;
  if (job && step === "map") return (
    <>
      {/* The stack calls headerTitle inline. Mount the stateful title as a component. */}
      <Stack.Screen options={{ title: "Who prints it?", headerTitle: props => <ExpressHeaderTitle {...props} />, headerRight: () => (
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
    proceed={() => { focusWhen(false); update({ ...filters, previousRequestId: undefined }); flow.go("map"); }} />;
}
