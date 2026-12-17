import { Stack } from "expo-router";
import type { Flow } from "@/hooks/useServiceOrder";
import { Files } from "@/components/orderFlow/Files";
import { BigNotice } from "@/components/orderFlow/BigOrder";
import { bigOrdersOn, sameProduct, type Timing } from "@/lib/oneOrder";
import { Platform, Text, useWindowDimensions } from "react-native";
import { HeaderTitle } from "expo-router/react-navigation";
import { serviceHeaderRight } from "@/components/orderFlow/ServiceHeaderActions";
import { Preview, ServicePill } from "./Preview";
import { Services, type Start } from "./Services";

// The question is too long for one line beside the bell on a narrow phone or
// with larger text. The steps after it go back to the stack's own title.
const TWO_LINES = {
  headerTitle: (props: Parameters<typeof HeaderTitle>[0]) => <HeaderTitle {...props} numberOfLines={2} style={[props.style, { fontSize: 16 }]} />,
  ...(Platform.OS === "ios" ? {} : {
    headerTitleContainerStyle: { flexGrow: 1, flexShrink: 1 },
    headerRightContainerStyle: { flexGrow: 0, flexBasis: "auto" as const },
  }),
};
const ONE_LINE = { headerTitle: undefined, headerTitleContainerStyle: undefined, headerRightContainerStyle: undefined };

export function OrderStart({ flow, start, timing, choose, focusWhen, proceed, missing = false }: {
  flow: Flow; start: Start; timing?: Timing; choose: (choice?: Timing) => void;
  focusWhen: boolean; proceed: () => void;
  /** The product of a kept draft is no longer offered. */
  missing?: boolean;
}) {
  const { job, step } = flow;
  const { width, fontScale } = useWindowDimensions();
  const tight = width / fontScale < 390;
  if (step === "services") return (
    <>
      <Stack.Screen options={{ title: "What do you want to print?", headerRight: serviceHeaderRight, ...(tight ? TWO_LINES : ONE_LINE) }} />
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
      <Stack.Screen options={{ title: step === "files" ? "Your files" : "Preview", headerRight: () => <ServicePill title={title} />, ...ONE_LINE }} />
      {step === "files" ? <Files flow={flow} job={job} /> :
        <Preview job={job} change={flow.change} timing={timing} choose={choose} focusWhen={focusWhen}
          error={flow.error} proceed={(hit, selected) => {
            choose(selected);
            if (!hit) return proceed();
            if (bigOrdersOn(flow.settings)) flow.setTrigger(hit);
            else flow.setError("This quantity needs GRIDGO review. Try a smaller quantity.");
          }} />}
      {flow.trigger && <BigNotice flow={flow} hit={flow.trigger} />}
    </>
  );
}
