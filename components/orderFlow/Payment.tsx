import { quantityUnit } from "@/lib/serviceOptions";
import { Banknote, QrCode, Store } from "lucide-react-native";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { CheckoutApproval } from "@/components/approval/CheckoutApproval";
import { ArtworkRightsBox } from "@/components/legal/ArtworkRightsBox";
import { needsReplacementAcknowledgement, replacementRule } from "@/lib/expressReplacement";
import { approvalStatus, useApproval } from "@/store/approval";
import { useArtworkRights } from "@/store/artworkRights";
import { CheckboxRow } from "@/components/form/CheckboxRow";
import { ArtworkPreview } from "./Preview";
import { FormScreen } from "@/components/FormScreen";
import type { Flow } from "@/hooks/useServiceOrder";
import { useThemeColors } from "@/hooks/useTheme";
import { linkLabel } from "@/lib/designLink";
import { formatPhp } from "@/lib/api";
import { pinPesos } from "@/lib/printerMap";
import { agreedPayment, agreementApproval, agreementScope, dateWords, dealExpired, jobSummary, paymentMethods, pickupLabel, type Deal } from "@/lib/serviceOrder";
import { useSession } from "@/store/session";
import { Action, artworkNames, Bar, ErrorLine, Mark } from "./Common";

export function Payment({ flow, deal }: { flow: Flow; deal: Deal }) {
  const router = useRouter();
  const scope = agreementScope(deal);
  const rights = useArtworkRights((state) => state.agreed[scope] === true);
  const proof = agreementApproval(flow.settings, flow.category);
  const draft = useApproval((state) => state.drafts[scope]);
  const status = proof ? approvalStatus(draft, proof, scope) : "given";
  const [acknowledged, acknowledge] = useState(false);
  useEffect(() => () => {
    useApproval.getState().withdraw(scope);
    useArtworkRights.getState().setAgreed(scope, false);
  }, [scope]);
  const user = useSession((s) => s.user);
  const colors = useThemeColors();
  const [choice, choose] = useState<"qr" | "cash">("qr");
  const [details, show] = useState(false);
  const [reviewed, review] = useState<string>();
  const p = agreedPayment(deal);
  if (!p || !deal.readyAt) return (
    <FormScreen contentContainerStyle={{ padding: 16, gap: 12 }}>
      <ErrorLine text={dealExpired(deal) ? "This request has expired." : "Review the latest request before paying."} />
      <Action title="View request" sub={flow.selection?.shop.name ?? "GRIDGO"} onPress={flow.back} />
    </FormScreen>
  );
  const money = [p.totalMinor, p.dueMinor, ...p.items.map((item) => item.amountMinor)].some((minor) => minor % 100 !== 0)
    ? formatPhp
    : pinPesos;
  const job = flow.job;
  const express = !!job?.service.express;
  const confirmed = !!p.expressConfirmation?.trim() && reviewed === p.expressConfirmation;
  const methods = paymentMethods(p, flow.settings, user, express);
  const selected = methods.includes(choice) ? choice : methods[0];
  const counterCash = express && selected === "cash";
  const needsAck = counterCash && needsReplacementAcknowledgement(flow.settings);
  const ready = rights && status === "given" && (!express || confirmed) && (!needsAck || acknowledged);
  return (
    <FormScreen
      contentContainerStyle={{ padding: 16, gap: 12 }}
      footer={
        p.held !== true && (
          <Bar>
            <ErrorLine text={flow.error} />
            <Action
              title={selected === "cash" ? "Place cash order" : "Pay " + money(p.dueMinor)}
              sub={counterCash ? "Pay at pickup" : selected === "cash" ? "Pay on delivery" : undefined}
              disabled={flow.busy || !!flow.placed || !selected || !ready}
              onPress={() => flow.checkout(selected, reviewed, acknowledged)}
            />
          </Bar>
        )
      }
    >
      <Text className="text-h2 font-bold text-text-primary">
        {p.held === true ? "Payment held" : selected === "cash" ? "Confirm your order" : "Review and pay"}
      </Text>
      {deal.expiresAt && !p.held && (
        <Text className="text-body text-text-secondary">{selected === "cash" ? "Confirm by " : "Pay by "}{dateWords(deal.expiresAt, true)}</Text>
      )}
      <View className="gap-3 rounded-card border border-outline bg-surface p-4">
        <View className="flex-row items-center gap-3 border-b border-outline-subtle pb-2">
          <Mark icon={Store} />
          <View className="flex-1">
            <Text className="text-body-lg font-bold text-text-primary">{flow.selection?.shop.name ?? "GRIDGO"}</Text>
            <Text className="text-caption text-text-secondary">
              {p.deliveryAddress || pickupLabel(p.pickup)} · {dateWords(deal.readyAt, true)}
            </Text>
          </View>
        </View>
        {p.items.map((item, i) => (
          <View key={i} className="flex-row gap-3">
            <Text className="flex-1 text-body text-text-secondary">{item.amountMinor < 0 && item.label === "Discount" ? "Member perk" : item.label}</Text>
            <Text className="text-body text-text-primary">{item.amountMinor < 0 ? "−" : ""}{money(Math.abs(item.amountMinor))}</Text>
          </View>
        ))}
        <View className="flex-row justify-between border-t border-outline-subtle pt-3">
          <Text className="text-body-lg font-bold text-text-primary">Total</Text>
          <Text className="text-body-lg font-bold text-text-primary">{money(p.totalMinor)}</Text>
        </View>
      </View>
      {p.held !== true && <Text className="text-body font-bold text-text-primary">Pay with</Text>}
      {p.held !== true && !methods.length && <ErrorLine text="No payment method is available. Check the request again." />}
      {methods.map((method) => (
        <Pressable
          key={method}
          accessibilityRole="radio"
          accessibilityState={{ selected: selected === method }}
          disabled={flow.busy}
          onPress={() => { choose(method); acknowledge(false); }}
          className="flex-row items-center gap-3 rounded-card border border-outline bg-surface p-4"
          style={selected === method && { borderColor: colors.ratingInk }}
        >
          <Mark icon={method === "qr" ? QrCode : Banknote} />
          <View className="flex-1">
            <Text className="text-body-lg font-bold text-text-primary">
              {method === "qr" ? "Pay by QR" : express ? "Cash at pickup" : "Cash on delivery"}
            </Text>
            <Text className="text-caption text-text-muted">
              {method === "qr" ? "GCash, Maya or a bank e-wallet" : express ? "Pay at the counter" : "Pay the rider when it arrives"}
            </Text>
          </View>
          <View className="h-6 w-6 items-center justify-center rounded-pill border border-outline">
            {method === selected && <View className="h-4 w-4 rounded-pill bg-action-yellow" />}
          </View>
        </Pressable>
      ))}
      {express && job && !p.held && (
        p.expressConfirmation?.trim() ? (
          <CheckboxRow
            label="Looks right"
            hint={[jobSummary(job), job.quantity + " " + quantityUnit(job.service, job.quantity), artworkNames(job)].join(" · ")}
            checked={confirmed}
            onChange={(checked) => review(checked ? p.expressConfirmation : undefined)}
            disabled={flow.busy}
          />
        ) : <ErrorLine text="Preview unavailable. Reopen the request before paying." />
      )}
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: details }}
        onPress={() => show(!details)}
        className="min-h-11 justify-center"
      >
        <Text className="text-body font-bold text-text-primary">
          {express ? (details ? "Hide preview" : "View preview") : (details ? "Hide details" : "View details")}
        </Text>
      </Pressable>
      {details && job && (
        express ? job.files.map(({ file }) => <ArtworkPreview key={file.fileId} file={file} />)
          : <Text className="text-body text-text-secondary">{artworkNames(job)}</Text>
      )}
      {needsAck && (
        <CheckboxRow label={replacementRule} checked={acknowledged} onChange={acknowledge} disabled={flow.busy} />
      )}
      {!p.held && !!selected && (
        <ArtworkRightsBox scope={scope} onOpen={(href) => router.push(href)} disabled={flow.busy} />
      )}
      {proof && job && !p.held && !!selected && (
        <CheckoutApproval
          method={proof}
          items={[{
            key: scope,
            name: job.service.name,
            quantity: job.quantity + " " + quantityUnit(job.service, job.quantity),
            specs: [jobSummary(job)],
            artwork: job.files.map(({ file }) => file.originalFilename).concat(job.links.map(linkLabel)),
            instructions: null,
            acceptedWarnings: [],
          }]}
          status={status}
          signature={draft?.signature ?? null}
          onTap={(checked) => {
            if (checked) useApproval.getState().approve(scope, scope);
            else useApproval.getState().withdraw(scope);
          }}
          onSign={() => router.push({ pathname: "/approval/sign", params: { scope, reviewed: scope } })}
          disabled={flow.busy}
          error={null}
        />
      )}
      {p.held === true && <Text className="text-caption text-text-muted">GRIDGO is holding your payment.</Text>}
    </FormScreen>
  );
}
