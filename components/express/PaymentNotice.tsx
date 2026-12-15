import { Text } from "react-native";

import { useServerDeadlineNow } from "@/hooks/useServerDeadlineNow";
import { expressPaymentLine, type ExpressPaymentOpening } from "@/lib/printerMap";
import { usePlatformSettings } from "@/store/platformSettings";
import { useSession } from "@/store/session";

/** Accept-first orders only allow cash at pickup, even when the card lists delivery cash. */
export function PaymentNotice({ opening }: { opening: ExpressPaymentOpening }) {
  const cash = usePlatformSettings((state) => state.settings?.cash);
  const account = useSession((state) => state.user?.accountType);
  const now = useServerDeadlineNow(opening.qrOpensAt);
  const mayPayAtCounter = opening.counterMinor != null
    && account === "individual"
    && cash?.enabled === true
    && opening.counterMinor < cash.limitMinor;
  if (mayPayAtCounter) return null;
  const line = expressPaymentLine(opening.qrOpensAt, now);
  return line ? (
    <Text className="text-caption font-medium text-text-primary" accessibilityLiveRegion="polite">
      {line}
    </Text>
  ) : null;
}
