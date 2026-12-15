import { useEffect, useMemo, useState } from "react";
import { Text, View } from "react-native";

import { checkBigOrder, type BigOrderCheck, type BigOrderItem, type CartLineRecord } from "@/lib/api";
import { bigOrderLine, cartLimitItems, expressLimitItems } from "@/lib/bigOrder";
import { useExpress } from "@/store/express";

function LimitCheck({ items }: { items: BigOrderItem[] }) {
  const [result, setResult] = useState<BigOrderCheck | null>(null);
  useEffect(() => {
    let active = true;
    checkBigOrder(items).then((answer) => {
      if (active) setResult(answer);
    }).catch(() => {
      // Missing route, switch turned off, or offline. Checkout remains authoritative.
    });
    return () => { active = false; };
  }, [items]);
  if (!result?.isBigOrder) return null;
  return (
    <View className="gg-panel gap-1" accessibilityLiveRegion="polite">
      <Text className="text-body font-bold text-text-primary">Big order · {bigOrderLine(result)}</Text>
      <Text className="text-caption text-text-secondary">Send your order as usual. GRIDGO will flag it for review.</Text>
    </View>
  );
}

// A changed quantity must clear the old result immediately, including during a slow read.
function Preview({ items }: { items: BigOrderItem[] }) {
  return items.length && items.length <= 50 ? <LimitCheck key={JSON.stringify(items)} items={items} /> : null;
}

export function CartBigOrderNotice({ lines }: { lines: CartLineRecord[] }) {
  const items = useMemo(() => cartLimitItems(lines), [lines]);
  return <Preview items={items} />;
}

export function GroupBigOrderNotice({ pages }: { pages: number }) {
  const items = useMemo(() => pages > 0 ? [{ express: "documents", quantity: pages }] : [], [pages]);
  return <Preview items={items} />;
}

export function ExpressBigOrderNotice({ pages }: { pages?: number | null }) {
  const prints = useExpress((state) => state.prints);
  const files = useExpress((state) => state.files);
  const items = useMemo(() => expressLimitItems(prints, files, pages), [prints, files, pages]);
  return <Preview items={items} />;
}
