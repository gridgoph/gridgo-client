import { Order } from "@/components/oneOrder/Order";
import { oneOrderOn } from "@/lib/oneOrder";
import { useState } from "react";
import { PausedRequest, RequestEntry } from "@/components/orderFlow/RequestEntry";
import { Redirect, Stack, useLocalSearchParams } from "expo-router";
import { usePreventRemove } from "expo-router/react-navigation";
import { categoryHeaderTitle } from "@/lib/categoryLook";
import { categoryHref } from "@/lib/docsPage";
import { activeDeal, orderFlowOn } from "@/lib/serviceOrder";
import { type PlatformSettings } from "@/lib/api";
import { useServiceOrder } from "@/hooks/useServiceOrder";
import { usePlatformSettings } from "@/store/platformSettings";
import { Services } from "@/components/orderFlow/Services";
import { Files } from "@/components/orderFlow/Files";
import { Preview } from "@/components/orderFlow/Preview";
import { BigOrder } from "@/components/orderFlow/BigOrder";
import { ShopMap } from "@/components/orderFlow/ShopMap";
import { Payment } from "@/components/orderFlow/Payment";

export default function ServiceRoute() {
  const { category, requestId, q, product, box, one, repeat } = useLocalSearchParams<{ category?: string; requestId?: string; q?: string; product?: string; box?: string; one?: string; repeat?: string }>();
  const id = typeof requestId === "string" && /^[\w-]+$/.test(requestId) ? requestId : undefined;
  const settings = usePlatformSettings((s) => s.settings);
  const [unified] = useState(() => (!id || one === "1") && oneOrderOn(settings));
  const [started] = useState(() => orderFlowOn(settings));
  if (id && one === "1" && !unified) return <PausedRequest />;
  if (unified) {
    if (!settings || !oneOrderOn(settings)) return <PausedRequest />;
    if (id) return <Order key={id} settings={settings} start={{ category: category || "request" }} requestId={id} repeat={repeat} />;
    if (!category || typeof category !== "string" || !/^[a-z0-9_]+$/.test(category)) return <Redirect href="/request/category" />;
    return <Order key={category + ":" + product} settings={settings} start={{ category, q, product, box }} />;
  }
  if (started && !orderFlowOn(settings)) return <PausedRequest />;
  if (id && !category && orderFlowOn(settings)) return <RequestEntry key={id} id={id} />;
  if (!category || typeof category !== "string" || !/^[a-z0-9_]+$/.test(category))
    return <Redirect href="/request/category" />;
  if (!settings || !orderFlowOn(settings)) return <Redirect href={categoryHref(category)} />;
  return <ServiceOrder key={category + ":" + id} requestId={id} category={category} settings={settings} />;
}

function ServiceOrder({ category, settings, requestId }: { category: string; requestId?: string; settings: PlatformSettings }) {
  const flow = useServiceOrder(category, settings, requestId);
  const { job, step, deal } = flow;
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
