import { useDesignPreview } from "@/store/designPreview";
import { Order } from "@/components/oneOrder/Order";
import { OneRequestGate } from "@/components/oneOrder/RequestGate";
import { agreedRequestsOn, oneOrderOn } from "@/lib/oneOrder";
import { draftFor } from "@/store/orderResume";
import { useSession } from "@/store/session";
import { useState } from "react";
import { PausedRequest, RequestEntry } from "@/components/orderFlow/RequestEntry";
import { Redirect, Stack, useLocalSearchParams } from "expo-router";
import { usePreventRemove } from "expo-router/react-navigation";
import { categoryHeaderTitle } from "@/lib/categoryLook";
import { categoryHref } from "@/lib/docsPage";
import { activeDeal, orderFlowOn } from "@/lib/serviceOrder";
import { type PlatformSettings } from "@/lib/api";
import { useKeepPlace } from "@/hooks/useKeepPlace";
import { useServiceOrder } from "@/hooks/useServiceOrder";
import { usePlatformSettings } from "@/store/platformSettings";
import { Services } from "@/components/orderFlow/Services";
import { Files } from "@/components/orderFlow/Files";
import { Preview } from "@/components/orderFlow/Preview";
import { BigOrder } from "@/components/orderFlow/BigOrder";
import { ShopMap } from "@/components/orderFlow/ShopMap";
import { Payment } from "@/components/orderFlow/Payment";

export default function ServiceRoute() {
  const preview = useDesignPreview(s => s.enabled);
  const { scannedShop, category, requestId, q, product, box, one, repeat, resume } = useLocalSearchParams<{ scannedShop?: string; category?: string; requestId?: string; q?: string; product?: string; box?: string; one?: string; repeat?: string; resume?: string }>();
  const id = typeof requestId === "string" && /^[\w-]+$/.test(requestId) ? requestId : undefined;
  const settings = usePlatformSettings((s) => s.settings);
  const [unified] = useState(() => !id && oneOrderOn(settings));
  const [started] = useState(() => id ? agreedRequestsOn(settings) : orderFlowOn(settings));
  const [saved] = useState(() => resume === "1" ? draftFor(useSession.getState().user?.id) : undefined);
  // A launch holds no switches until GRIDGO answers. Wait for that answer.
  if (id && one === "1") return <OneRequestGate>
    {settings && <Order key={id} settings={settings} start={{ category: category || "request" }} requestId={id} repeat={repeat} />}
  </OneRequestGate>;
  if (unified) {
    if (!settings || !oneOrderOn(settings)) return <PausedRequest />;
    if (!category || typeof category !== "string" || !/^[a-z0-9_]+$/.test(category)) return <Redirect href="/request/category" />;
    return <Order key={category + ":" + product} settings={settings} saved={saved}
      scannedShop={preview && !saved && typeof scannedShop === "string" ? scannedShop : undefined}
      start={saved ? { category, q: saved.q } : { category, q, product, box }} />;
  }
  const open = id ? agreedRequestsOn(settings) : orderFlowOn(settings);
  if (started && !open) return <PausedRequest />;
  // The copy of the settings kept on the phone has no switches in it.
  if (id && !open && !settings?.newOrderFlow && !settings?.oneOrderFlow)
    return <OneRequestGate older off={<Redirect href={category ? categoryHref(category) : "/request/category"} />} />;
  if (id && !category && open) return <RequestEntry key={id} id={id} />;
  if (!category || typeof category !== "string" || !/^[a-z0-9_]+$/.test(category))
    return <Redirect href="/request/category" />;
  if (!settings || !open) return <Redirect href={categoryHref(category)} />;
  return <ServiceOrder key={category + ":" + id} requestId={id} category={category} settings={settings} />;
}

function ServiceOrder({ category, settings, requestId }: { category: string; requestId?: string; settings: PlatformSettings }) {
  const flow = useServiceOrder(category, settings, requestId);
  const { job, step, deal } = flow;
  // A big order sent from the one flow is followed here.
  useKeepPlace(requestId && oneOrderOn(settings) ? { request: requestId, big: true, category } : undefined);
  const titles = {
    services: categoryHeaderTitle(category),
    files: "Your files",
    preview: "Preview",
    map: deal?.supplierId === null ? "Big order" : "Pick a shop",
    big: "Big order",
    payment: "Payment",
  };
  usePreventRemove(!flow.paused && step !== "services" && !(step === "map" && activeDeal(deal) && !flow.editing) && !flow.placed, flow.back);
  if (flow.paused) return <PausedRequest />;
  return (
    <>
      <Stack.Screen options={{ title: titles[step] }} />
      {step === "services" && <Services flow={flow} />}
      {job && step === "files" && <Files flow={flow} job={job} />}
      {job && step === "preview" && <Preview flow={flow} job={job} />}
      {job && step === "big" && <BigOrder flow={flow} job={job} />}
      {job && step === "map" && <ShopMap flow={flow} job={job} />}
      {deal && step === "payment" && <Payment key={deal.id + ":" + deal.version} flow={flow} deal={deal} />}
    </>
  );
}
