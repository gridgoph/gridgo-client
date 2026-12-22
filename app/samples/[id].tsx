import { useCallback, useEffect, useRef, useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { Pressable } from "@/components/Pressable";
import { useFocusEffect, useLocalSearchParams, useRouter, type Href } from "expo-router";

import { ConfirmDialog } from "@/components/ConfirmDialog";
import { ErrorState } from "@/components/ErrorState";
import { FormScreen } from "@/components/FormScreen";
import { PrimaryButton } from "@/components/PrimaryButton";
import { PrintSticker } from "@/components/PrintSticker";
import { Screen } from "@/components/Screen";
import { SecondaryButton } from "@/components/SecondaryButton";
import { BatchOrderPanel } from "@/components/sampleFirst/BatchOrderPanel";
import { SampleDecision } from "@/components/sampleFirst/SampleDecision";
import { SkeletonBlock } from "@/components/Skeleton";
import { OrderRecordContext, SpecRow } from "@/components/SpecRow";
import { StatusChip } from "@/components/StatusChip";
import { useLiveRefresh } from "@/hooks/useLiveRefresh";
import { useServerDeadlineNow } from "@/hooks/useServerDeadlineNow";
import { ApiError, formatPhp, type CatalogItem, type SampleBatch, type SampleBatchPricing } from "@/lib/api";
import { serverClockKnown, serverNow } from "@/lib/serverClock";
import { listingNow, takeListing } from "@/lib/listingCache";
import { readyByDate } from "@/lib/readyTime";
import {
  batchPriceAt,
  batchSize,
  canCancelBatch,
  canResample,
  defaultBatchPricing,
  holdLine,
  sampleStage,
  sampleStatusView,
} from "@/lib/sampleFirst";
import { cartIsOpen, cartLineCount, useCart } from "@/store/cart";
import { useSampleBatches } from "@/store/sampleBatches";

/**
 * One sample and the batch it stands for (gridgo-api#222).
 *
 * Where the sample stands leads, with the held price's clock. Then the one
 * thing to do at this stage: wait for the sample, approve or reject it, order
 * the batch, or order a new sample after a rejection. Both orders are linked
 * from here, and the batch as it was saved closes the screen.
 */
export default function SampleBatchScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const generation = useSampleBatches((state) => state.generation);
  const sampleId = typeof id === "string" && /^sbd_[A-Za-z0-9_-]{1,96}$/.test(id) ? id : "";
  return <SampleDetail key={`${generation}:${sampleId}`} id={sampleId} />;
}

function SampleDetail({ id }: { id: string }) {
  const router = useRouter();
  const batch = useSampleBatches((state) => (id ? state.byId[id] : undefined));
  const readError = useSampleBatches((state) => (id ? state.readError[id] : null));
  const busy = useSampleBatches((state) => state.busy);
  const actionError = useSampleBatches((state) => state.actionId === id ? state.actionError : null);
  const focused = useRef(false);
  const [listingRead, setListingRead] = useState(0);
  const [proposal, setProposal] = useState<string | null>(null);
  const [changed, setChanged] = useState(false);
  const [quantity, setQuantity] = useState<number | null>(null);
  const [pricing, setPricing] = useState<SampleBatchPricing | null>(null);
  const [cancelling, setCancelling] = useState(false);

  // A live refresh re-reads at the quantity on screen, or its price would never land.
  const shownQuantity = useRef<number | null>(null);
  const load = useCallback(
    () => (id ? useSampleBatches.getState().load(id, shownQuantity.current ?? undefined) : undefined),
    [id],
  );
  useLiveRefresh(["orders", "catalog"], () => {
    // Resume also clears the listing cache. Re-read its pack size along with the prices.
    setListingRead((read) => read + 1);
    return load();
  }, { refreshOnFocus: false });
  useFocusEffect(
    useCallback(() => {
      focused.current = true;
      useSampleBatches.getState().clearActionError();
      setPricing(null);
      setChanged(false);
      setProposal(null);
      setCancelling(false);
      // Back from checkout or the order: start again from the saved batch.
      shownQuantity.current = null;
      setQuantity(null);
      void load();
      return () => { focused.current = false; };
    }, [load]),
  );

  // Another quantity is priced by GRIDGO, a beat after the last tap.
  useEffect(() => {
    shownQuantity.current = quantity;
    if (!id || quantity == null) return;
    const timer = setTimeout(() => {
      if (focused.current) void useSampleBatches.getState().load(id, quantity);
    }, 300);
    return () => clearTimeout(timer);
  }, [id, quantity]);

  // The listing says what one unit of the batch is (a pack of 100, a piece).
  const itemId = batch?.catalogItemId ?? null;
  const [listing, setListing] = useState<CatalogItem | null>(() => listingNow(itemId));
  const [removed, setRemoved] = useState(false);
  useEffect(() => {
    if (!itemId) return;
    let live = true;
    takeListing(itemId)
      .then((item) => {
        if (live) {
          setListing(item);
          setRemoved(false);
        }
      })
      .catch((error) => {
        if (live && error instanceof ApiError && (error.status === 403 || error.status === 404)) {
          setListing(null);
          setRemoved(true);
        }
      });
    return () => {
      live = false;
    };
  }, [itemId, listingRead]);

  const now = useServerDeadlineNow(batch?.heldUntil);
  const holdDue = batch?.holdActive && !!batch.heldUntil && serverClockKnown() && now >= Date.parse(batch.heldUntil);
  useEffect(() => {
    if (holdDue && focused.current) void load();
  }, [holdDue, load]);

  const batchQuantity = quantity ?? batch?.batch.quantity ?? 0;
  const chosenPricing = batch
    ? (pricing === "held" && batch.canOrderAtHeldPrice) || (pricing === "current" && batch.canOrderAtCurrentPrice)
      ? pricing
      : defaultBatchPricing(batch)
    : null;
  const amount = batch && chosenPricing ? batchPriceAt(batch, chosenPricing, batchQuantity) : null;
  const quote = batch && amount != null && !readError && !holdDue
    ? JSON.stringify([batch.id, batch.version, batchQuantity, chosenPricing, amount, batch.heldUntil])
    : null;
  if (proposal && proposal !== quote) {
    setProposal(null);
    setChanged(true);
  }

  if (!batch) {
    if (!id || readError) {
      return (
        <Screen edges={["bottom"]}>
          <ScrollView contentContainerClassName="gg-page gap-4 pb-8 pt-4">
            <ErrorState
              label="Sample not loaded"
              body={readError || "Open My samples and choose a sample to review."}
              onRetry={id ? () => void load() : undefined}
            />
            <SecondaryButton label="My samples" onPress={() => router.replace("/samples")} />
          </ScrollView>
        </Screen>
      );
    }
    return (
      <Screen edges={["bottom"]}>
        <View className="gg-page gap-3 pt-4" accessibilityLabel="Loading your sample">
          <SkeletonBlock className="h-24 w-full rounded-card" />
          <SkeletonBlock className="h-48 w-full rounded-card" />
        </View>
      </Screen>
    );
  }

  const stage = sampleStage(batch);
  const view = sampleStatusView(batch);
  const hold = stage === "approved" && !batch.canOrderAtHeldPrice && !removed ? null : holdLine(batch, now);
  const unavailable = removed || listing?.sampleAvailable === false;
  const discontinued = stage === "approved" && removed && !batch.canOrderAtHeldPrice && !batch.canOrderAtCurrentPrice;

  const openOrder = (orderId: string) => router.push(`/order/${orderId}` as Href);

  const orderNewSample = (replaces: boolean) =>
    router.push({
      pathname: "/request/listing",
      params: {
        itemId: batch.catalogItemId,
        sample: "1",
        quantity: String(batch.batch.quantity),
        ...(replaces ? { replaces: batch.id } : {}),
      },
    });

  // The phone keeps one basket. The batch opens as its own, so a basket
  // already holding other things is asked about before it is set aside.
  const orderBatch = async (accepted: string | null) => {
    setProposal(null);
    const state = useSampleBatches.getState();
    if (state.busy || !chosenPricing || !accepted) return;
    // Never roll a held-price confirmation over to another price or quantity.
    const expired = chosenPricing === "held" && batch.heldUntil && serverClockKnown()
      && Date.parse(batch.heldUntil) <= serverNow().getTime();
    if (accepted !== quote || state.byId[id] !== batch || state.readError[id] || expired) {
      setChanged(true);
      void load();
      return;
    }
    const cart = await state.orderBatch(batch.id, chosenPricing, batchQuantity);
    if (!cart || !focused.current || useSampleBatches.getState().generation !== state.generation) return;
    useCart.getState().adopt(cart);
    router.push("/checkout");
  };
  const onOrder = () => {
    if (!quote) return;
    setChanged(false);
    if (cartIsOpen(useCart.getState())) setProposal(quote);
    else void orderBatch(quote);
  };

  return (
    <FormScreen
      contentContainerStyle={{ paddingBottom: 40 }}
      overlay={
        <>
          <ConfirmDialog
            visible={!!proposal && proposal === quote}
            question="Set your basket aside?"
            body={basketLine(cartLineCount(useCart.getState()), batchSize(listing, batchQuantity), amount)}
            confirmLabel={chosenPricing === "held" ? "Order at the held price" : "Order at today's price"}
            cancelLabel="Keep my basket"
            busy={busy != null}
            onConfirm={() => void orderBatch(proposal)}
            onCancel={() => setProposal(null)}
          />
          <ConfirmDialog
            visible={cancelling && !readError && canCancelBatch(batch)}
            question="Cancel this batch?"
            body="This ends any held price and cancels the batch. Your sample order stays as it is."
            confirmLabel="Cancel the batch"
            cancelLabel="Keep it"
            tone="destructive"
            busy={busy === "cancel"}
            onConfirm={() => void useSampleBatches.getState().cancel(batch.id).then(() => setCancelling(false))}
            onCancel={() => setCancelling(false)}
          />
        </>
      }
    >
      <View className="gg-page gap-6 pt-2">
        <View className="gap-2">
          <View className="flex-row items-center gap-3">
            <PrintSticker name="sample" size={46} />
            <View className="min-w-0 flex-1 items-start gap-1">
              <Text className="text-h2 text-text-primary" accessibilityRole="header">{batch.itemName ?? "Your product"}</Text>
              <StatusChip tone={view.tone} label={view.label} icon={view.icon} />
            </View>
          </View>
          {stage !== "decide" && !discontinued && !(stage === "rejected" && unavailable) ? <Text className="text-body text-text-secondary">{view.line}</Text> : null}
          {hold ? <Text className="text-caption text-text-secondary">{hold}</Text> : null}
        </View>

        {readError && stage !== "approved" ? (
          <ErrorState label="Sample not updated" body={readError} onRetry={() => void load()} />
        ) : null}
        {changed && stage === "approved" && !readError ? (
          <Text className="text-body text-text-primary" accessibilityRole="alert">
            The price changed. Review the batch before ordering.
          </Text>
        ) : null}
        {stage === "decide" ? (
          <SampleDecision batch={batch} disabled={!!readError} />
        ) : null}

        {discontinued && !readError ? (
          <View className="gg-card gap-3">
            <Text className="text-body-lg font-bold text-text-primary" accessibilityRole="header">Product unavailable</Text>
            <Text className="text-body text-text-secondary">
              This shop no longer lists the product. Choose a similar one to start a new order.
            </Text>
            <SecondaryButton label="Browse products" onPress={() => router.push("/request/category")} />
          </View>
        ) : stage === "approved" ? (
          <BatchOrderPanel
            batch={batch}
            listing={listing}
            quantity={batchQuantity}
            onQuantity={setQuantity}
            pricing={chosenPricing}
            onPricing={setPricing}
            onOrder={onOrder}
            onNewSample={unavailable ? undefined : () => orderNewSample(false)}
            readError={readError ?? null}
            onRetry={() => void load()}
            reviewing={!!holdDue}
          />
        ) : null}

        {canResample(batch) ? (
          unavailable ? (
            <Text className="text-body text-text-secondary">This product no longer offers samples.</Text>
          ) : (
            <PrimaryButton label="Order a new sample" disabled={!!readError || !!busy} onPress={() => orderNewSample(true)} />
          )
        ) : null}

        {actionError ? (
          <Text className="text-body text-error" accessibilityLiveRegion="polite">
            {actionError}
          </Text>
        ) : null}

        <View className="gap-3">
          <SecondaryButton label="Open the sample order" onPress={() => openOrder(batch.sampleOrderId)} />
          {batch.batchOrderId ? (
            <SecondaryButton label="Open the batch order" onPress={() => openOrder(batch.batchOrderId!)} />
          ) : null}
        </View>

        <BatchRecord batch={batch} listing={listing} />

        {canCancelBatch(batch) ? (
          <Pressable
            onPress={() => setCancelling(true)}
            disabled={!!readError || busy != null}
            accessibilityRole="button"
            className="gg-touch items-center justify-center"
            style={({ pressed }) => (pressed ? { opacity: 0.6 } : undefined)}
          >
            <Text className="text-button text-text-secondary">Cancel this batch</Text>
          </Pressable>
        ) : null}
      </View>
    </FormScreen>
  );
}

/** The batch as it was saved, and what the client decided about the sample. */
function BatchRecord({ batch, listing }: { batch: SampleBatch; listing: CatalogItem | null }) {
  const note = typeof batch.batch.specialInstructions === "string" ? batch.batch.specialInstructions.trim() : "";
  const approvedAt = batch.approval ? readyByDate(batch.approval.at) : null;
  const rejectedAt = batch.rejection ? readyByDate(batch.rejection.at) : null;
  return (
    <View className="gap-1">
      <Text className="text-overline text-text-muted">YOUR BATCH</Text>
      <OrderRecordContext.Provider value>
        <View className="gg-card">
          <SpecRow label="Product" value={batch.itemName ?? "—"} />
          <SpecRow label="Quantity" value={batchSize(listing, batch.batch.quantity)} />
          {note ? <SpecRow label="Notes" value={note} /> : null}
          {approvedAt ? (
            <SpecRow label="Approved" value={batch.approval?.samplePhotoFileId ? `${approvedAt}, with a photo` : approvedAt} />
          ) : null}
          {rejectedAt && batch.rejection ? <SpecRow label="Rejected" value={`${rejectedAt}: ${batch.rejection.reason}`} /> : null}
        </View>
      </OrderRecordContext.Provider>
    </View>
  );
}

function basketLine(count: number, size: string, amount: number | null | undefined): string {
  const items = count === 1 ? "1 item" : `${count} items`;
  return `This batch replaces the ${items} in your basket on this phone. Printing for ${size} costs ${amount != null ? formatPhp(amount) : "—"}, plus delivery.`;
}
