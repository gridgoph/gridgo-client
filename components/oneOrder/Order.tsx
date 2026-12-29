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
import { useKeepPlace } from "@/hooks/useKeepPlace";
import { useSwitchCheck } from "@/hooks/useSwitchCheck";
import type { OrderDraft, OrderPlace } from "@/store/orderResume";
import { bigOrdersOn, type Timing } from "@/lib/oneOrder";
import type { Filters, Printer } from "@/lib/onePrinter";
import { readRequest, submission, type Detail } from "@/lib/oneRequest";
import { restoreDraft, draftOf, type Lost } from "@/lib/orderDraft";
import { dateWords } from "@/lib/serviceOrder";
import { serviceHeaderRight } from "@/components/orderFlow/ServiceHeaderActions";
import { BigNotice, BigOrder } from "@/components/orderFlow/BigOrder";
import { ShopMap } from "@/components/orderFlow/ShopMap";
import { Payment } from "@/components/orderFlow/Payment";
import { ExpressPill } from "@/components/express/ExpressChrome";
import { PausedRequest } from "@/components/orderFlow/RequestEntry";
import { Request } from "./Request";
import { OrderStart } from "./Start";
import { ServicePill } from "./Preview";
import { PrinterStep, type Destination } from "./Printer";
import { PLAIN_HEADER, QUESTION_HEADER } from "./header";
import { hasList, type Start } from "./Services";

export function Order({ settings, start, requestId, repeat, saved, scannedShop }: { scannedShop?: string; settings: PlatformSettings; start: Start; requestId?: string; repeat?: string; saved?: OrderDraft }) {
  const flow = useServiceOrder(start.category, settings, undefined, true);
  const { job, step, deal } = flow;
  const [choice, choose] = useState<Timing>();
  const timing = choice ?? { mode: "now" as const };
  const { width, fontScale } = useWindowDimensions();
  // The date pill, bell and theme switch leave no room for the title on a
  // narrow phone or with larger text. The pill then sits under the header.
  const compact = width / fontScale < 390;
  const [focus, focusWhen] = useState(false);
  const [destination, prefer] = useState<Destination>(saved?.destination ?? "pickup");
  const [filters, update] = useState<Filters>({
    place: null, verifiedOnly: saved?.verifiedOnly ?? false, previousRequestId: saved?.previousRequestId,
  });
  const [resuming, resume] = useState(requestId);
  const [restoring, restored] = useState(saved);
  const [gone, lose] = useState(false);
  const [lost, ask] = useState<Lost>({});
  const noLinks = !!lost.links && !job?.links.length;
  const noNotes = !!lost.notes && !job?.specialInstructions?.trim();
  useSwitchCheck();
  const [detail, show] = useState<Detail>();
  const [busy, wait] = useState(false);
  const lock = useRef(false);
  const last = useRef<ReturnType<typeof submission> | null>(null);
  const [owner] = useState(liveGeneration);
  usePreventRemove(!resuming && !restoring && !detail && step !== "services" && !(step === "files" && !hasList(start)) && !flow.placed && !deal, () => {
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
  const [missing, unavailable] = useState(false);
  const { restoreJob, go, setError } = flow;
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

  // A kept draft is rebuilt from GRIDGO's answers before anything is drawn.
  useEffect(() => {
    if (!restoring) return;
    let current = true;
    const live = () => current && owner === liveGeneration();
    void restoreDraft(restoring).then(answer => {
      if (!live()) return;
      if (answer) {
        restoreJob(answer.job);
        choose(answer.timing);
        go(answer.step);
        setError(answer.notice);
        ask(answer.lost);
      }
      unavailable(!answer);
      restored(undefined);
    }, () => { if (live()) report("Couldn’t reopen your order. Check your connection and try again."); });
    return () => { current = false; };
  }, [restoring, owner, go, restoreJob, setError, reload]);

  const sent = detail?.deal.id ?? resuming;
  let place: OrderPlace | null = null;
  if (sent) place = gone || repeat && resuming ? null : { request: sent };
  else if (deal) place = { request: deal.id, big: true, category: start.category };
  else if (job && step !== "payment") place = { draft: draftOf(job, step === "big" ? "preview" : step, {
    category: start.category, q: start.q, timing: choice, destination, verifiedOnly: filters.verifiedOnly,
    previousRequestId: filters.previousRequestId, uploading: flow.uploading || undefined,
    hadLinks: noLinks, hadNotes: noNotes,
  }) };
  useKeepPlace(restoring ? undefined : place);

  if (flow.paused) return <PausedRequest />;
  if (restoring || (repeat && resuming)) return <View className="gg-page">
    <Stack.Screen options={{ title: "Your files", ...PLAIN_HEADER }} />
    <ErrorLine text={repeatError} retry={() => { report(""); retry(n => n + 1); }} />
    {!repeatError && <Text className="text-body text-text-primary">Checking your files…</Text>}
  </View>;
  const id = detail?.deal.id ?? resuming;
  if (id) return <Request settings={settings} preferred={destination} key={id} id={id} initial={detail} gone={() => lose(true)} next={({ request, deal }) => {
    last.current = null;
    flow.restoreJob(request.job);
    choose(deal.mode === "now" ? { mode: "now" } : { mode: "dated", date: request.date });
    update({ ...filters, previousRequestId: deal.id });
    flow.go("map");
    resume(undefined);
    show(undefined);
  }} />;
  const bigHeader = <Stack.Screen options={{ title: "Big order", ...PLAIN_HEADER }} />;
  if (job && step === "big") return <>
    {bigHeader}
    <BigOrder flow={flow} job={job} initialDate={choice?.mode === "dated" ? choice.date : undefined} />
  </>;
  if (job && deal && step === "payment") return <Payment flow={flow} deal={deal} />;
  if (job && step === "map" && deal) return <>{bigHeader}<ShopMap flow={flow} job={job} /></>;
  if (job && step === "map") return (
    <>
      <Stack.Screen options={{ title: "Who prints it?", ...QUESTION_HEADER, headerRight: () => (
        <View className="flex-row items-center">
          {!compact && (timing.mode === "now" ? <ExpressPill /> : <ServicePill title={dateWords(timing.date)} />)}
          {serviceHeaderRight()}
        </View>
      ) }} />
      {compact && <View className="items-end bg-canvas px-4 pt-1">
        {timing.mode === "now" ? <ExpressPill /> : <ServicePill title={dateWords(timing.date)} />}
      </View>}
      <PrinterStep scannedShop={scannedShop} clearError={() => flow.setError("")} job={job} timing={timing} filters={filters} update={update} destination={destination} prefer={prefer}
        send={send} busy={busy} error={flow.error}
        admin={hit => {
          if (bigOrdersOn(settings)) flow.setTrigger(hit);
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
  return <OrderStart flow={flow} start={start} missing={missing} timing={choice} choose={choose} focusWhen={focus}
    missingLink={noLinks} missingNotes={noNotes} filesDone={() => ask({ ...lost, links: false })}
    proceed={() => { focusWhen(false); ask({}); update({ ...filters, previousRequestId: undefined }); flow.go("map"); }} />;
}
