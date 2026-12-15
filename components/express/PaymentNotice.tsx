import { Text } from "react-native";

import { useServerDeadlineNow } from "@/hooks/useServerDeadlineNow";
import { expressPaymentLine, type ExpressPaymentOpening } from "@/lib/printerMap";
import { usePlatformSettings } from "@/store/platformSettings";
import { useSession } from "@/store/session";

/** A price card's cash list describes delivery. An individual may still
 * pay at a shop counter below the platform limit. Leave that choice open. */
export function PaymentNotice({ opening }: { opening: ExpressPaymentOpening }) {
  const cash = usePlatformSettings((state) => state.settings?.cash);
  const account = useSession((state) => state.user?.accountType);
  const now = useServerDeadlineNow(opening.qrOpensAt);
  const mayPayAtCounter = opening.counterMinor != null
    && (!account || account === "individual")
    && (!cash || (cash.enabled && opening.counterMinor < cash.limitMinor));
  if (mayPayAtCounter) return null;
  const line = expressPaymentLine(opening.qrOpensAt, now);
  return line ? (
    <Text className="text-caption font-medium text-text-primary" accessibilityLiveRegion="polite">
      {line}
    </Text>
  ) : null;
}
