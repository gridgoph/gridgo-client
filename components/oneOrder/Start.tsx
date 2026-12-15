import { Stack } from "expo-router";
import type { Flow } from "@/hooks/useServiceOrder";
import { Files } from "@/components/orderFlow/Files";
import { BigNotice } from "@/components/orderFlow/BigOrder";
import { sameProduct, type Timing } from "@/lib/oneOrder";
import { orderFlowOn } from "@/lib/serviceOrder";
import { Preview, ServicePill } from "./Preview";
import { Services, type Start } from "./Services";

export function OrderStart({ flow, start, timing, choose, focusWhen, proceed }: {
  flow: Flow; start: Start; timing?: Timing; choose: (choice?: Timing) => void;
  focusWhen: boolean; proceed: () => void;
}) {
  const { job, step } = flow;
  if (step === "services") return (
    <>
      <Stack.Screen options={{ title: "What do you want to print?" }} />
      <Services start={job ? { ...start, product: undefined } : start} pick={(service, box) => {
        if (sameProduct(job, service, box)) return flow.go("files");
        choose(undefined);
        flow.pick(service, box);
      }} />
    </>
  );
  if (!job) return null;
  const title = job.service.name;
  return (
    <>
      <Stack.Screen options={{ title: step === "files" ? "Your files" : "Preview", headerRight: () => <ServicePill title={title} /> }} />
      {step === "files" ? <Files flow={flow} job={job} /> :
        <Preview job={job} change={flow.change} timing={timing} choose={choose} focusWhen={focusWhen}
          error={flow.error} proceed={(hit, selected) => {
            choose(selected);
            if (!hit) return proceed();
            if (flow.settings.bigOrders?.enabled && orderFlowOn(flow.settings)) flow.setTrigger(hit);
            else flow.setError("This quantity needs GRIDGO review. Try a smaller quantity.");
          }} />}
      {flow.trigger && <BigNotice flow={flow} hit={flow.trigger} />}
    </>
  );
}
