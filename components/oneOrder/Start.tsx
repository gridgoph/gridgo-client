import { Stack } from "expo-router";
import type { Flow } from "@/hooks/useServiceOrder";
import { Files } from "@/components/orderFlow/Files";
import { BigNotice } from "@/components/orderFlow/BigOrder";
import { bigOrdersOn, sameProduct, type Timing } from "@/lib/oneOrder";
import { Text } from "react-native";
import { PLAIN_HEADER, QUESTION_HEADER } from "./header";
import { Preview, ServicePill } from "./Preview";
import { Services, type Start } from "./Services";

export function OrderStart({ flow, start, timing, choose, focusWhen, proceed, missing = false, missingLink, missingNotes, filesDone }: {
  flow: Flow; start: Start; timing?: Timing; choose: (choice?: Timing) => void;
  focusWhen: boolean; proceed: () => void;
  /** The product of a kept draft is no longer offered. */
  missing?: boolean;
  /** Typed before the app closed and not kept, so it is asked for again. */
  missingLink?: boolean; missingNotes?: boolean;
  filesDone?: () => void;
}) {
  const { job, step } = flow;
  if (step === "services") return (
    <>
      <Stack.Screen options={{ title: "What do you want to print?", ...QUESTION_HEADER }} />
      {missing && <Text accessibilityRole="alert" className="bg-canvas px-4 pt-3 text-body text-text-primary">That product isn’t available right now. Choose another.</Text>}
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
      <Stack.Screen options={{ title: step === "files" ? "Your files" : "Preview", ...PLAIN_HEADER, headerRight: () => <ServicePill title={title} /> }} />
      {step === "files" ? <Files flow={flow} job={job} missingLink={missingLink} done={filesDone} /> :
        <Preview job={job} change={flow.change} timing={timing} choose={choose} focusWhen={focusWhen}
          missingNotes={missingNotes} error={flow.error} proceed={(hit, selected) => {
            choose(selected);
            if (!hit) return proceed();
            if (bigOrdersOn(flow.settings)) flow.setTrigger(hit);
            else flow.setError("This quantity needs GRIDGO review. Try a smaller quantity.");
          }} />}
      {flow.trigger && <BigNotice flow={flow} hit={flow.trigger} />}
    </>
  );
}
