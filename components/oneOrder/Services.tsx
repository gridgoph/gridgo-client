import { ChevronRight, Search } from "lucide-react-native";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, Text, TextInput, View } from "react-native";
import { FormScreen } from "@/components/FormScreen";
import { ServiceSymbol } from "@/components/express/ShopProfileParts";
import { ErrorLine } from "@/components/orderFlow/Common";
import { useThemeColors } from "@/hooks/useTheme";
import { canChoose, oneServices } from "@/lib/oneOrder";
import { pinPesos } from "@/lib/printerMap";
import { availableOptions } from "@/lib/serviceOptions";
import type { PrintService } from "@/lib/serviceOrder";
import { Label } from "./Controls";

export type Start = { category: string; q?: string; product?: string; box?: string };
export function serviceHref(query: string, service: PrintService, box?: string) {
  return { pathname: "/services" as const, params: { category: "search", q: query, product: service.serviceId, box } };
}

/** An order opened from a past request names no category, so it has no list to step back to. */
export const hasList = ({ category }: Start) => category !== "request";

export type PickService = (service: PrintService, box?: string) => void;

function rows(services: PrintService[]) {
  const all = services.flatMap<{ service: PrintService; box?: string; title: string }>(service => {
    const box = service.controls.find(c => c.key === "box");
    if (box && service.serviceId.startsWith("listing_"))
      return availableOptions(box).map(o => ({ service, box: o.id, title: o.label }));
    return [{ service, title: service.name }];
  });
  // GRIDGO can list one product twice: a template with no shops yet, and the
  // shops' own live listings. Only the one a client can order is drawn.
  const same = (title: string) => title.trim().toLowerCase();
  // A live listing's row is titled by the shops' product ("Tarpaulin"), so its
  // service name ("Tarpaulins & banners") counts too.
  const live = new Set(all.filter(row => canChoose(row.service)).flatMap(row => [same(row.title), same(row.service.name)]));
  return all.filter(row => canChoose(row.service) || !live.has(same(row.title)));
}

export function Services({ start, pick }: { start: Start; pick: PickService }) {
  const [query, search] = useState(start.q ?? "");
  const c = useThemeColors();
  return (
    <FormScreen contentContainerStyle={{ padding: 18, gap: 16 }}>
      <View className="flex-row items-center gap-3 rounded-pill border border-action-yellow bg-surface px-4">
        <Search color={c.textSecondary} size={20} />
        <TextInput accessibilityLabel="Search services" value={query} onChangeText={search}
          className="min-h-14 flex-1 text-body text-text-primary" placeholder="Search what GRIDGO prints" placeholderTextColor={c.textMuted} />
      </View>
      <ServiceResults category={hasList(start) ? start.category : ""} query={query} pick={pick} start={start} />
    </FormScreen>
  );
}

export function ServiceResults({ query, category, pick, start }: { start?: Start; query: string; category: string; pick: PickService }) {
  const initial = useRef(start);
  const onPick = useRef(pick);
  useEffect(() => { onPick.current = pick; });
  const [result, set] = useState<{ items?: PrintService[]; error?: string; key: string }>();
  const [attempt, retry] = useState(0);
  const c = useThemeColors();
  const key = JSON.stringify([category, query, attempt]);
  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      oneServices(category, query, controller.signal).then(({ services }) => {
        if (controller.signal.aborted) return;
        const open = initial.current;
        initial.current = undefined;
        const match = open?.product && services.find(s => s.serviceId === open.product && canChoose(s));
        if (open && match && query === (open.q ?? "")) onPick.current(match, open.box);
        else set({ key, items: services });
      }).catch(() => {
        if (!controller.signal.aborted) set({ key, error: "Services couldn’t load. Check your connection." });
      });
    }, query ? 250 : 0);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [query, key, category]);
  if (!result || result.key !== key) return <ActivityIndicator accessibilityLabel="Checking services" />;
  if (result.error) return <ErrorLine text={result.error} retry={() => retry(n => n + 1)} />;
  const options = rows(result.items ?? []);
  // The yellow mark leads to something a client can order.
  const first = options.findIndex(({ service }) => canChoose(service));
  return (
    <View className="gap-3">
      {!!query && <Label>{options.length + (options.length === 1 ? " result" : " results")}</Label>}
      {!options.length && <Text className="text-body text-text-secondary">No matching services yet. Try another search.</Text>}
      {options.map(({ service, box, title }, i) => {
        const open = canChoose(service);
        const rate = service.rates.find(r => r.clientBasePriceMinor > 0);
        return (
          <Pressable key={service.serviceId + ":" + box} accessibilityRole="button" disabled={!open}
            accessibilityState={{ disabled: !open }} onPress={() => pick(service, box)}
            className="min-h-20 flex-row items-center gap-3 rounded-card bg-surface-variant px-4 py-3">
            <View className={i === first ? "h-11 w-11 items-center justify-center rounded-field bg-action-yellow" : "h-11 w-11 items-center justify-center rounded-field bg-surface-high"}>
              <ServiceSymbol symbol={service.symbol} color={i === first ? c.actionYellowOn : c.textPrimary} />
            </View>
            <View className="flex-1">
              <Text className="text-body-lg font-bold text-text-primary">{title}</Text>
              <Text className="text-caption text-text-secondary">
                {open ? [box ? service.name : service.description, rate && "from " + pinPesos(rate.clientBasePriceMinor) + " " + rate.unit].filter(Boolean).join(" · ") : "Coming soon"}
              </Text>
            </View>
            {open && <ChevronRight size={18} color={c.textSecondary} />}
          </Pressable>
        );
      })}
    </View>
  );
}
