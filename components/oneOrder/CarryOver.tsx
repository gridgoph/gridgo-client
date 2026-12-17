import { Redirect, useRouter } from "expo-router";
import { useEffect } from "react";
import { ActivityIndicator } from "react-native";
import { Screen } from "@/components/Screen";
import { oneStart } from "@/lib/oneOrder";
import { startingDraft } from "@/lib/orderDraft";
import { useOrderResume } from "@/store/orderResume";
import { useReorderJob } from "@/store/reorderJob";
import { useSession } from "@/store/session";

/**
 * Takes an older screen to the one flow when the switch arrives after it was
 * opened. A file already handed on, from a reorder or from Express, comes too.
 */
export function CarryOver({ category, subcategory, plan = false, carried }: {
  category: string; subcategory?: string | null; plan?: boolean;
  /** The job in hand belongs to this errand, not to one left earlier. */
  carried: boolean;
}) {
  const router = useRouter();
  const owner = useSession(s => s.user?.id);
  const start = oneStart(category, subcategory, plan);
  const { product } = start;
  const job = useReorderJob(s => s.job);
  const mine = carried && !!owner && !!product && job?.lineId === null && oneStart(category, job.subcategory).product === product;
  const files = mine ? job.files : undefined;
  useEffect(() => {
    if (!owner || !product || !files) return;
    useOrderResume.getState().prepare(owner, startingDraft({ category: start.category, product, name: product }, files.map(f => f.fileId)));
    useReorderJob.getState().clear();
    router.replace({ pathname: "/services", params: { category: start.category, resume: "1" } });
  }, [files, owner, product, router, start.category]);
  if (!mine) return <Redirect href={{ pathname: "/services", params: start }} />;
  return <Screen><ActivityIndicator accessibilityLabel="Opening your order" /></Screen>;
}
