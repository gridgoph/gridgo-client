import { Text, View } from "react-native";
import { ServiceFeeRow } from "@/components/ServiceFeeRow";
import { printingLabel, type Printer } from "@/lib/onePrinter";
import { pinPesos } from "@/lib/printerMap";
import { serviceFeeVisibleToClient } from "@/lib/serviceFee";
import type { Job } from "@/lib/serviceOrder";
import { usePlatformSettings } from "@/store/platformSettings";

/**
 * What the selected shop's price covers (7AF18935): the sheet showed a bare
 * total, so a client could not check it before sending. Only what the map
 * sends is drawn. Its price is printing with GRIDGO's fee inside and no
 * delivery, which Pay quotes once the shop accepts: Printing + Delivery =
 * Total there. The fee row explains and never names an amount.
 */
export function PrinterPrice({ job, shop, method }: { job: Job; shop: Printer; method?: "pickup" | "delivery" }) {
  const settings = usePlatformSettings(s => s.settings);
  if (!shop.price) return null;
  return (
    <View className="gap-1 rounded-field bg-surface-variant px-3 py-2" testID="one-printer-breakdown">
      <Row label={printingLabel(job)} value={pinPesos(shop.price.totalMinor)} amount />
      {serviceFeeVisibleToClient(settings) && <ServiceFeeRow explainOnly rateBps={null} divider={false} compact showInfoIcon />}
      {method && <Row label={method === "delivery" ? "Delivery" : "Pickup"} value={method === "delivery" ? "Added at Pay" : "Set at Pay"} />}
    </View>
  );
}

// The value drops under its label when both cannot share the line (320 dp, text 2.0): neither is cut.
function Row({ label, value, amount }: { label: string; value: string; amount?: boolean }) {
  return (
    <View className="flex-row flex-wrap items-center justify-between gap-x-3" accessible accessibilityLabel={label + ", " + value}>
      <Text className="text-body text-text-secondary">{label}</Text>
      <Text className={amount ? "text-body text-text-primary" : "text-body text-text-secondary"}>{value}</Text>
    </View>
  );
}
