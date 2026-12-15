import { rememberOrder } from "@/store/oneOrders";
import { Stack, useRouter } from "expo-router";
import { Clock, MapPin } from "lucide-react-native";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Pressable, Text, View } from "react-native";
import { CheckoutApproval } from "@/components/approval/CheckoutApproval";
import { CheckboxRow } from "@/components/form/CheckboxRow";
import { FormScreen } from "@/components/FormScreen";
import { ArtworkRightsBox } from "@/components/legal/ArtworkRightsBox";
import { Action, artworkNames, Bar, ErrorLine, Steps } from "@/components/orderFlow/Common";
import { usePayQuote } from "@/hooks/usePayQuote";
import { useServerDeadlineNow } from "@/hooks/useServerDeadlineNow";
import { useThemeColors } from "@/hooks/useTheme";
import { ApiError, type ApprovalBody, type PlatformSettings } from "@/lib/api";
import { approvalDevice } from "@/lib/approvalProof";
import { userFacingError } from "@/lib/copy";
import { distanceLabel } from "@/lib/express";
import { needsReplacementAcknowledgement, replacementRule } from "@/lib/expressReplacement";
import { liveGeneration } from "@/lib/live";
import { checkoutAttempt, offeredMethods, type Destination, type Method } from "@/lib/onePay";
import { listRequests, type Detail } from "@/lib/oneRequest";
import { pinPesos } from "@/lib/printerMap";
import { dateWords, agreementApproval, jobSummary } from "@/lib/serviceOrder";
import { quantityUnit } from "@/lib/serviceOptions";
import { useApproval, approvalStatus } from "@/store/approval";
import { useArtworkRights, artworkRightsPayload } from "@/store/artworkRights";
import { ArtworkPreview } from "@/components/orderFlow/Preview";
import { Choices, Label } from "./Controls";

type Props = {
  detail: Detail; settings: PlatformSettings; preferred: Destination;
  timeLeft?: string; messageBox: (locked: boolean) => ReactNode;
  cancel: () => void; refresh: () => Promise<void>; busy: boolean; error: string;
};

export function Pay(props: Props) {
  const { detail: { deal, request: { shop } }, preferred } = props;
  const router = useRouter();
  const c = useThemeColors();
  const modes = deal.fulfillmentModes ?? [];
  const [choice, choose] = useState(preferred);
  const mode = modes.includes(choice) ? choice : modes[0];
  const [editing, edit] = useState(false);
  const pricing = usePayQuote(deal, mode);
  const { quote, address, places, choose: select, error, retry } = pricing;
  const { placing, footer, options } = useConfirmation(props, pricing);
  const pickup = mode === "pickup";
  const point = quote?.pickup;
  const distance = point?.distanceMeters ?? NaN;
  const locked = placing || props.busy;
  const messages = deal.events.filter(event => event.kind === "message");
  const sent = messages[messages.length - 1];
  const latest = messages.reverse().find(message => !message.mine);
  const title = <Stack.Screen options={{ title: "Pay" }} />;
  return (
    <FormScreen contentContainerStyle={{ padding: 18, gap: 16 }}
      footer={footer}>
      {title}
      <Steps index={3} unified />
      <View className="gap-1 rounded-card border border-action-yellow bg-surface-variant p-4">
        <Text className="text-body font-bold text-rating-ink">{shop.name} accepted your order</Text>
        <Text className="text-caption text-text-secondary">
          {!!deal.agreedMinor && pinPesos(deal.agreedMinor)} agreed · {deal.mode === "now" ? "Print now" : dateWords(deal.date)}
          {Number.isFinite(shop.distanceMeters) && " · " + (shop.distanceApproximate ? "about " : "") + distanceLabel(shop.distanceMeters) + " from you"}
        </Text>
        <Text accessibilityRole="timer" className="text-body font-bold text-text-primary">
          {props.timeLeft && deal.mode === "now" ? "Time left to pay " + props.timeLeft : "Pay by " + dateWords(deal.expiresAt, true)}
        </Text>
      </View>
      {latest && <Text accessibilityLiveRegion="polite" className="self-start rounded-card bg-surface-variant px-3 py-2 text-body text-text-primary">
        {latest.text}
      </Text>}
      {sent?.mine && <Text className="self-end rounded-card bg-action-yellow px-3 py-2 text-body text-action-yellow-on">{sent.text}</Text>}
      {props.messageBox(locked)}
      <Choices segmented options={["delivery","pickup"].filter(m => modes.includes(m as Destination)).map(id =>
        ({ id, label: id === "pickup" ? "Pickup" : "Delivery", selected: id === mode }))}
        choose={id => { if (!locked && id !== mode) { choose(id as Destination); edit(false); retry(); } }} />
      {!modes.length && <ErrorLine text="No collection or delivery option is available. Check the request again." retry={props.refresh} />}
      {!!mode && <View className="flex-row items-center gap-3 border-b border-outline pb-3">
        <View className="h-11 w-11 items-center justify-center rounded-pill bg-error/10"><MapPin color={c.error} size={19} /></View>
        <View className="flex-1 gap-1">
          <Text className="text-body-lg font-bold text-text-primary">{pickup ? point?.name ?? "Checking pickup…" : address?.label ?? "Choose delivery address"}</Text>
          <Text className="text-caption text-text-secondary">{pickup ?
            [point?.address !== point?.name && point?.address, point && Number.isFinite(distance) && distanceLabel(distance) + " away"].filter(Boolean).join(" · ")
            : quote?.deliveryAddress ?? address?.addressLine}</Text>
        </View>
        {!pickup && <Pressable accessibilityRole="button" disabled={locked} className="gg-touch justify-center" onPress={() => edit(!editing)}>
          <Text className="text-body font-bold text-rating-ink">Edit</Text>
        </Pressable>}
      </View>}
      {mode === "delivery" && (editing || !address) && <>
        {places.map(p => <Pressable key={p.id} accessibilityRole="radio" disabled={locked} accessibilityState={{ selected: p.id === address?.id }}
          className="min-h-12 justify-center" onPress={() => { select(p.id); edit(false); }}>
          <Text className="text-body text-text-primary">{p.label} · {p.addressLine}</Text>
        </Pressable>)}
        <Pressable className="gg-btn-secondary" accessibilityRole="button" disabled={locked} onPress={() => router.push("/saved-places")}>
          <Text className="text-button text-text-primary">Manage saved places</Text>
        </Pressable>
      </>}
      {point && <View className="flex-row items-center gap-3">
        <Clock color={c.info} size={20} />
        <Text className="flex-1 text-body-lg font-bold text-text-primary">Ready for pick up {dateWords(point.readyAt, true)}</Text>
      </View>}
      {quote && !pickup && <View className="gap-2">
        <Label>Delivery</Label>
        <View className="flex-row flex-wrap items-center justify-between rounded-card border-2 border-action-yellow p-4">
          <Text className="text-body font-bold text-text-primary">GRIDGO rider</Text>
          <Text className="text-body-lg font-bold text-text-primary">{pinPesos(quote.payment.deliveryFeeMinor)}</Text>
        </View>
      </View>}
      <ErrorLine text={error} retry={retry} />
      <ErrorLine text={props.error} retry={props.refresh} />
      {options}
      <Pressable accessibilityRole="button" disabled={locked} className="min-h-11 items-center justify-center" onPress={props.cancel}>
        <Text className="text-body font-bold text-text-secondary">Cancel request</Text>
      </Pressable>
    </FormScreen>
  );
}

function useConfirmation({ detail, settings, refresh, busy }: Props, { quote, retry, reviewId, checking }: ReturnType<typeof usePayQuote>) {
  const { deal, request: { job } } = detail;
  const router = useRouter();
  const [placing, setPlacing] = useState(false);
  const lock = useRef(false);
  const [owner] = useState(liveGeneration);
  const last = useRef<ReturnType<typeof checkoutAttempt> | null>(null);
  const [error, warn] = useState("");
  const [category, setCategory] = useState("");
  const scope = ["one-order", deal.id, reviewId].join(":");
  const rights = useArtworkRights(s => s.agreed[scope] === true);
  const draft = useApproval(s => s.drafts[scope]);
  const [choice, choose] = useState<{ scope: string; method: Method }>();
  const [accepted, consent] = useState<string>();
  const [reviewed, review] = useState<string>();
  const [acknowledged, acknowledge] = useState<string>();
  const [expanded, expand] = useState(false);
  const now = useServerDeadlineNow(quote?.expiresAt);
  const needsCategory = settings.approvalProofRequired && !category;
  useEffect(() => {
    if (!needsCategory || !quote) return;
    let active = true;
    void listRequests().then(({ requests }) => {
      const code = requests.find(r => r.id === deal.id)?.categoryCode;
      if (active && code) setCategory(code);
    }).catch(() => {});
    return () => { active = false; };
  }, [needsCategory, deal.id, quote]);
  useEffect(() => () => {
    useApproval.getState().withdraw(scope);
    useArtworkRights.getState().setAgreed(scope, false);
  }, [scope]);
  if (!quote) return { placing, footer: null, options: null };
  const { payment: p, priceChange } = quote;
  const methods = offeredMethods(quote, deal, now);
  const method = choice?.scope === scope && methods.includes(choice.method) ? choice.method : methods[0];
  const pickup = quote.fulfillmentMode === "pickup";
  const express = deal.mode === "now";
  const needsAck = express && method === "cash" && needsReplacementAcknowledgement(settings);
  const proof = category && agreementApproval(settings, category);
  const status = proof ? approvalStatus(draft, proof, scope) : "given";
  const locked = busy || placing || checking;
  const reason = locked ? "Checking your request…" :
    !method ? (p.held ? "Payment held." : "Check the available payment options.") :
    priceChange && accepted !== quote.quoteId ? "Confirm the new total." :
    express && reviewed !== scope ? "Check the preview and select Looks right." :
    needsAck && acknowledged !== scope ? "Review the file replacement rule." :
    !rights ? "Confirm you have the right to print this artwork." :
    needsCategory ? "Checking approval requirements…" :
    status !== "given" ? "Approve the print details." : "";
  const ready = !reason;

  async function place() {
    if (!quote || !ready || lock.current || owner !== liveGeneration()) return;
    lock.current = true;
    setPlacing(true);
    warn("");
    try {
      if (last.current?.version !== deal.version || last.current.quoteId !== quote.quoteId || last.current.method !== method) {
        const artworkRights = await artworkRightsPayload();
        const approval: ApprovalBody | undefined = proof ? {
          accepted: true, method: proof, device: await approvalDevice(),
          ...(proof === "drawn" ? { signatureFileId: await useApproval.getState().signatureFileId(scope) } : {}),
        } : undefined;
        if (owner !== liveGeneration() || !useArtworkRights.getState().agreed[scope]) return;
        last.current = checkoutAttempt(deal, quote, method, {
          approval, artworkRights, confirmed: reviewed === scope ? quote.payment.expressConfirmation : undefined,
          consent: accepted === quote.quoteId, replacement: needsAck,
        });
      }
      const placed = await last.current.run();
      if (owner !== liveGeneration()) return;
      rememberOrder(placed.orderId, deal.id);
      router.replace({
        pathname: placed.express ? "/express/order/[id]" : "/order/[id]",
        params: { id: placed.orderId, ...(placed.express && method === "qr" ? { receipt: "1" } : {}) },
      });
    } catch (failure) {
      await refresh();
      if (failure instanceof ApiError && failure.status === 409) retry();
      warn(userFacingError(failure, "Couldn’t confirm your order. Check your connection and try again."));
    } finally {
      lock.current = false;
      setPlacing(false);
    }
  }

  const quantity = job.quantity + " " + quantityUnit(job.service, job.quantity);
  const options = <>
    {methods.length > 0 && <>
      <Label>Pay with</Label>
      <Choices segmented options={methods.map(id => ({
        id, selected: id === method, label: id === "qr" ? "QR / e-wallet" : pickup ? "Pay cash on counter" : "Cash on delivery",
      }))} choose={id => {
        if (!locked) { choose({ scope, method: id as Method }); acknowledge(undefined); }
      }} />
    </>}
    {p.qrOpensAt && !methods.includes("qr") && <ErrorLine text={"QR opens " + dateWords(p.qrOpensAt, true)} retry={retry} />}
    {!method && !p.qrOpensAt && <ErrorLine text={p.held ? "Payment held" : "Check your total and payment options again."} retry={retry} />}
    {priceChange && <CheckboxRow label={"I agree to the new total of " + pinPesos(p.totalMinor)}
      hint={"Voucher unavailable. Printing changed from " + pinPesos(priceChange.previousPrintMinor) + " to " + pinPesos(priceChange.printMinor) + "."}
      checked={accepted === quote.quoteId} onChange={yes => consent(yes ? quote.quoteId : undefined)} disabled={locked} />}
    {method && express && <>
      <CheckboxRow label="Looks right" hint={[jobSummary(job), quantity, artworkNames(job)].join(" · ")}
        checked={reviewed === scope} onChange={yes => review(yes ? scope : undefined)} disabled={locked} />
      <Pressable accessibilityRole="button" accessibilityState={{ expanded }} className="min-h-11 justify-center" onPress={() => expand(!expanded)}>
        <Text className="text-body font-bold text-text-primary">{expanded ? "Hide preview" : "View preview"}</Text>
      </Pressable>
      {expanded && job.files.map(({ file }) => <ArtworkPreview key={file.fileId} file={file} />)}
    </>}
    {needsAck && <CheckboxRow label={replacementRule} checked={acknowledged === scope}
      onChange={yes => acknowledge(yes ? scope : undefined)} disabled={locked} />}
    {method && <ArtworkRightsBox scope={scope} onOpen={href => router.push(href)} disabled={locked} />}
    {needsCategory && <ErrorLine text="Checking approval requirements…" retry={retry} />}
    {!!proof && !!method && <CheckoutApproval method={proof} items={[{
      key: scope, name: job.service.name, quantity, specs: [jobSummary(job)], artwork: [artworkNames(job)],
      instructions: job.specialInstructions ?? null, acceptedWarnings: [],
    }]} status={status} signature={draft?.signature ?? null}
      onTap={yes => yes ? useApproval.getState().approve(scope, scope) : useApproval.getState().withdraw(scope)}
      onSign={() => router.push({ pathname: "/approval/sign", params: { scope, reviewed: scope } })}
      disabled={locked} error={null} />}
  </>;
  const footer = <Bar>
    <View className="flex-row flex-wrap justify-between">
      <Text className="text-body-lg text-text-primary">Total</Text>
      <Text className="text-h2 font-bold text-rating-ink" accessibilityLiveRegion="polite">{pinPesos(p.totalMinor)}</Text>
    </View>
    <Text className="text-caption text-text-secondary">
      Print {pinPesos(p.clientItemSubtotalMinor)}
      {p.items?.filter(item => item.amountMinor < 0).map(item => " − " + pinPesos(Math.abs(item.amountMinor)) + " member perk")}
      {(!pickup || p.deliveryFeeMinor > 0) && (pickup ? " + pickup " : " + delivery ") + pinPesos(p.deliveryFeeMinor)}
      {method === "cash" && (pickup ? " · pay cash at the counter" : " · pay on delivery")}
      {method === "qr" && p.dueMinor < p.totalMinor && " · due now " + pinPesos(p.dueMinor)}
    </Text>
    <ErrorLine text={error} />
    {!!reason && !placing && <Text accessibilityLiveRegion="polite" className="text-caption text-text-secondary">{reason}</Text>}
    <Action title={placing ? "Checking order…" : pickup ? "Place order - Pickup" : "Place order - Delivery"}
      disabled={!ready} onPress={place} />
  </Bar>;
  return { placing, options, footer };
}
