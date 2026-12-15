import { RequestRow } from "./RequestRow";
import { useRouter } from "expo-router";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { ServiceSymbol } from "@/components/express/ShopProfileParts";
import { useThemeColors } from "@/hooks/useTheme";
import { FormScreen } from "@/components/FormScreen";
import { Steps, ErrorLine } from "./Common";
import type { Flow } from "@/hooks/useServiceOrder";
import { categoryHref } from "@/lib/docsPage";
import { expressFeeRuleWords, pinPesos } from "@/lib/printerMap";
import { positive, serviceRate } from "@/lib/serviceOrder";

function SymbolTile({ symbol, muted = false }: { symbol: string; muted?: boolean }) {
  const colors = useThemeColors();
  return (
    <View className="h-11 w-11 items-center justify-center rounded-md bg-surface-variant">
      <ServiceSymbol symbol={symbol} color={muted ? colors.textMuted : colors.ratingInk} />
    </View>
  );
}

export function Services({ flow }: { flow: Flow }) {
  const router = useRouter();
  const rows = flow.services?.map((service) => {
    const rate = serviceRate(flow.category, service);
    const page = service.express === "documents" && rate?.gridgoFeeRule && positive(rate.perPageMinor ?? 0)
      ? rate.perPageMinor
      : null;
    return { service, rate, page, fee: page ? expressFeeRuleWords(rate?.gridgoFeeRule) : null };
  }) ?? [];
  const soon = rows.filter((row) => !row.rate);
  const empty = flow.services?.length === 0;
  return (
    <FormScreen contentContainerStyle={{ padding: 16, gap: 10 }}>
      <Steps index={-1} />
      {flow.requests.map((request) => (
        <View key={request.id} className="gg-card-flush">
          <RequestRow request={request} disabled={flow.busy} onPress={() => flow.resume(request.id)} />
        </View>
      ))}
      <Text className="text-body text-text-secondary">
        Estimated prices from shops near you. The final price is agreed with the shop.
      </Text>
      {!flow.services && !flow.error && <ActivityIndicator />}
      <ErrorLine text={empty ? "No services available yet." : flow.error} retry={flow.retry} />
      {(empty || !!flow.error) && (
        <Pressable
          accessibilityRole="button"
          onPress={() => router.replace(categoryHref(flow.category))}
          className="gg-btn-secondary"
        >
          <Text className="text-button text-text-primary">Use existing order flow</Text>
        </Pressable>
      )}
      {rows.map(
        ({ service, rate, page, fee }) =>
          rate && (
            <Pressable
              key={service.serviceId}
              accessibilityRole="button"
              onPress={() => flow.pick(service)}
              className="min-h-20 flex-row items-center gap-3 rounded-card border border-outline bg-surface p-3"
            >
              <SymbolTile symbol={service.symbol} />
              <View className="min-w-0 flex-1 gap-1">
                <Text className="text-body-lg font-bold text-text-primary">{service.name}</Text>
                <Text numberOfLines={1} className="text-caption text-text-secondary">
                  {service.description}
                </Text>
                <Text className="text-caption text-success">{service.readyLine}</Text>
                {fee && <Text className="text-caption text-text-secondary">{fee}</Text>}
              </View>
              <View style={{ maxWidth: "40%" }}>
                <Text className="text-right text-body font-bold text-text-primary">
                  from {pinPesos(page ?? rate.clientBasePriceMinor)}
                </Text>
                <Text className="text-right text-caption text-text-muted">{rate.unit}</Text>
              </View>
            </Pressable>
          ),
      )}
      {!!soon.length && <Text className="mt-1 text-caption font-bold tracking-widest text-text-muted">COMING SOON</Text>}
      {soon.map(({ service }) => (
        <View
          key={service.serviceId}
          accessible
          accessibilityState={{ disabled: true }}
          className="flex-row items-center gap-3 rounded-card border border-dashed border-outline bg-surface px-3 py-2 opacity-60"
        >
          <SymbolTile symbol={service.symbol} muted />
          <Text className="flex-1 text-body font-bold text-text-secondary">{service.name}</Text>
          <Text className="rounded-pill bg-surface-variant px-2 py-1 text-caption font-bold text-text-muted">SOON</Text>
        </View>
      ))}
    </FormScreen>
  );
}
