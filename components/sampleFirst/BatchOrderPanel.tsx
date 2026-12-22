import { Text, View } from "react-native";
import { Pressable } from "@/components/Pressable";

import { ErrorState } from "@/components/ErrorState";
import { QuantityStepper } from "@/components/form/QuantityStepper";
import { PrimaryButton } from "@/components/PrimaryButton";
import { ChoiceList, type Choice } from "@/components/sampleFirst/ChoiceList";
import { SkeletonLine } from "@/components/Skeleton";
import { formatPhp, type CatalogItem, type SampleBatch, type SampleBatchPricing } from "@/lib/api";
import { batchOrderLabel, batchPriceAt, batchSize, batchStepperUnit, heldPriceNote } from "@/lib/sampleFirst";
import { useSampleBatches } from "@/store/sampleBatches";

/**
 * Ordering the batch an approved sample stands for (gridgo-api#222).
 *
 * The quantity can change and lands in whichever held bulk price applies;
 * everything else keeps the sample's specs, because the approval is what the
 * batch is held to. Both prices are shown beside each other: the held one
 * while the hold lasts, and today's, which is what is left once it ends.
 * They are printing only, fee inside; checkout adds delivery.
 */
export function BatchOrderPanel({
  batch,
  listing,
  quantity,
  onQuantity,
  pricing,
  onPricing,
  onOrder,
  onNewSample,
  readError,
  onRetry,
  reviewing,
}: {
  batch: SampleBatch;
  /** The listing, once read, to say the batch in its own unit. */
  listing: CatalogItem | null;
  quantity: number;
  onQuantity: (next: number) => void;
  pricing: SampleBatchPricing | null;
  onPricing: (next: SampleBatchPricing) => void;
  onOrder: () => void;
  onNewSample?: () => void;
  readError: string | null;
  onRetry: () => void;
  reviewing: boolean;
}) {
  const busy = useSampleBatches((state) => state.busy != null);
  const ordering = useSampleBatches((state) => state.actionId === batch.id && state.busy === "order");
  const held = reviewing ? undefined : batchPriceAt(batch, "held", quantity);
  const current = reviewing ? undefined : batchPriceAt(batch, "current", quantity);
  const chosenPrice = pricing === "held" ? held : pricing === "current" ? current : null;

  const choices: Choice<SampleBatchPricing>[] = [
    {
      value: "held",
      label: "Held price",
      // The clock is already under the status; only say why the hold is out of reach.
      note: batch.canOrderAtHeldPrice ? null : heldPriceNote(batch),
      disabled: !batch.canOrderAtHeldPrice,
      trailing: <PriceFigure minor={held} />,
      trailingLabel: priceSpoken(held),
    },
    {
      value: "current",
      label: "Today's price",
      note: !batch.canOrderAtCurrentPrice && !reviewing ? "Unavailable for this batch" : null,
      disabled: !batch.canOrderAtCurrentPrice,
      trailing: <PriceFigure minor={current} />,
      trailingLabel: priceSpoken(current),
    },
  ];

  return (
    <View className="gap-4">
      <View className="gap-2">
        <Text className="text-body-lg font-bold text-text-primary" accessibilityRole="header">Batch quantity</Text>
        <QuantityStepper
          value={quantity}
          unit={batchStepperUnit(listing)}
          description={listing ? batchSize(listing, quantity) : `Quantity · ${quantity.toLocaleString("en-PH")}`}
          onChange={onQuantity}
          disabled={busy}
        />
      </View>

      {readError ? (
        <ErrorState label="Price not updated" body={readError} onRetry={onRetry} />
      ) : (
        <>
          <View className="gap-2">
            <Text className="text-body-lg font-bold text-text-primary" accessibilityRole="header">Printing price</Text>
            <ChoiceList label="Batch price" choices={choices} selected={pricing} onSelect={onPricing} disabled={busy || reviewing} />
            <Text className="text-caption text-text-secondary" accessibilityLiveRegion="polite">
              {reviewing || chosenPrice === undefined
                ? "Updating price…"
                : chosenPrice == null
                  ? "No price for this quantity. Try a different amount."
                  : "Delivery is added at checkout."}
            </Text>
          </View>
          {pricing ? (
            <PrimaryButton
              label={ordering ? "Opening your order…" : batchOrderLabel(pricing)}
              disabled={busy || chosenPrice == null}
              onPress={onOrder}
            />
          ) : null}
        </>
      )}

      {onNewSample ? (
        <Pressable
          onPress={onNewSample}
          disabled={busy || !!readError}
          accessibilityRole="button"
          className="gg-touch items-center justify-center"
          style={({ pressed }) => (pressed ? { opacity: 0.6 } : undefined)}
        >
          <Text className="text-button text-text-secondary">Order a new sample</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/** A figure, a skeleton while that quantity is being priced, or a dash when it cannot be. */
function PriceFigure({ minor }: { minor: number | null | undefined }) {
  if (minor === undefined) return <SkeletonLine width="w-16" />;
  return <Text className="max-w-full text-body font-bold text-text-primary">{minor == null ? "—" : formatPhp(minor)}</Text>;
}

function priceSpoken(minor: number | null | undefined): string | null {
  if (minor === undefined) return "being worked out";
  return minor == null ? "not available for this quantity" : formatPhp(minor);
}
