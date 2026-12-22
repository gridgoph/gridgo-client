import { useRouter } from "expo-router";
import { useState } from "react";
import { Text, View } from "react-native";

import { ArtworkGuidanceRecord } from "@/components/ArtworkGuidanceRecord";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { CoverSpineRecord } from "@/components/CoverSpineRecord";
import { ErrorState } from "@/components/ErrorState";
import { ExactColoursRecord } from "@/components/ExactColoursRecord";
import { PrimaryButton } from "@/components/PrimaryButton";
import { ProductPreview } from "@/components/ProductPreview";
import { SecondaryButton } from "@/components/SecondaryButton";
import { SpecRow } from "@/components/SpecRow";
import type { Order } from "@/lib/api";
import * as api from "@/lib/api";
import { orderFileGuidance } from "@/lib/artworkGuidance";
import { userFacingError } from "@/lib/copy";
import { formatDeadline } from "@/lib/deadline";
import { formatPriceRange } from "@/lib/orderState";
import { lineAttachments } from "@/lib/artworkAttachments";
import { orderArtwork, proofArtwork } from "@/lib/orderArtwork";
import { artworkSummary } from "@/lib/orderSections";
import { describeQuantity } from "@/lib/quantity";

type Props = {
  order: Order;
  /** Catalog family, for the mockup template on the artwork proof. */
  family: string | null;
  unit: string;
  /** Resolved through the taxonomy by the screen — never the stored code. */
  materialLabel: string;
  finishLabel: string | null;
  onUpdated: (order: Order) => void;
};

/**
 * The artwork proof Operations prepares before the job goes out for matching.
 *
 * This is the client's only proof decision now. The supplier print proof loop
 * was removed from the platform to simplify fulfilment — the client watches
 * the supplier's milestones instead of signing off their proof.
 *
 * Approving is not a row tap: the decision restates what is being committed
 * to. Requesting changes always carries a reason, because it sends the job
 * back to someone. Verbs stay consistent — Approve leads to Approved.
 */
export function ProofDecision({
  order,
  family,
  unit,
  materialLabel,
  finishLabel,
  onUpdated,
}: Props) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmApprove, setConfirmApprove] = useState(false);

  const files = orderArtwork(order);
  const links = (order.productionItems ?? []).flatMap(lineAttachments).filter((entry) => entry.kind === "link");
  const { fileId: artworkFileId, item: proofItem } = proofArtwork(order);
  const itemSize = typeof proofItem?.structuredSpec?.size === "string" ? proofItem.structuredSpec.size : null;
  const artworkFiles = files.filter((file) => file.kind === "artwork").length;
  const moreFiles = files.length > (artworkFileId ? 1 : 0) || links.length > 0;
  const range = order.priceRange;
  // The print check recorded with the order: what was flagged, and what the client accepted.
  const checks = [...orderFileGuidance(order.productionItems).values()].filter(
    (record) => (record.file.warnings ?? []).length > 0,
  );
  const several = new Set(checks.map((record) => record.itemName)).size > 1;
  // GRIDGO records this approval (gridgo-client#248): it is signed by hand,
  // with a photo of the sample received, on a screen of its own. An API from
  // before approval records keeps the one-question confirmation.
  const signsApproval = Boolean(order.approvalProof);

  const approve = async () => {
    setBusy(true);
    setError(null);
    try {
      onUpdated(
        await api.transitionOrder(order.id, "approved_for_matching", {
          note: "Approved by client",
        }),
      );
      setConfirmApprove(false);
    } catch (e) {
      setError(
        userFacingError(
          e,
          "That decision did not go through. Check the timeline below and try again.",
        ),
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <View className="gap-5">
      {/* No status chip here: the order header above already carries the
          state once, and a screen that says it twice reads as a draft. */}
      <View className="gap-2">
        <Text className="text-h2 text-text-primary">Approve your artwork proof</Text>
        <Text className="text-body text-text-secondary">
          {signsApproval
            ? "Compare the printed sample with these details before signing."
            : "Check your print details. Approval sends this order for matching."}
        </Text>
      </View>

      {artworkFileId || order.artworkName ? (
        <View className="gap-2">
          <ProductPreview
            family={family}
            subcategoryCode={proofItem?.subcategoryCode}
            // The order's own name is its newest file's, which may not be the one shown.
            artworkName={artworkFiles > 1 ? "Your artwork" : order.artworkName}
            productName={proofItem?.itemName || order.title}
            size={itemSize || order.size}
            artworkFileId={artworkFileId}
          />
          {artworkFiles > 1 ? (
            <Text className="text-body text-text-secondary">
              {`This preview shows 1 of ${artworkFiles} files. Open Details to check the rest before you approve.`}
            </Text>
          ) : null}
        </View>
      ) : null}

      <View className="gg-card">
        <SpecRow label="Quantity" value={describeQuantity(order.quantity, unit)} whole />
        <SpecRow label="Size" value={order.size || "—"} whole />
        <SpecRow label="Material" value={materialLabel} whole />
        {finishLabel ? <SpecRow label="Finish" value={finishLabel} whole /> : null}
        <SpecRow label="Deadline" value={formatDeadline(order.deadline)} whole />
        {moreFiles ? (
          <SpecRow label="Files in Details" value={artworkSummary({ files: files.length, links: links.length })} whole />
        ) : !artworkFileId && !order.artworkName ? (
          <SpecRow label="Artwork" value="No file attached" whole />
        ) : null}
        {range ? (
          <View className="gap-1 pt-3">
            <View className="flex-row flex-wrap items-baseline justify-between gap-x-4">
              <Text className="text-body-lg text-text-secondary">Estimated print</Text>
              <Text className="ml-auto max-w-full text-right text-h3 text-text-primary">
                {formatPriceRange(range.subtotalMinMinor, range.subtotalMaxMinor)}
              </Text>
            </View>
            <Text className="text-caption text-text-muted">
              Delivery is added once a supplier is assigned, and the exact price is set when
              they accept.
            </Text>
          </View>
        ) : null}
      </View>

      {checks.length ? (
        <View className="gg-card gap-3">
          <Text className="text-h3 text-text-primary">Print check</Text>
          {checks.map((record) => (
            <ArtworkGuidanceRecord
              key={record.file.fileId}
              record={record}
              name={several ? record.itemName : undefined}
            />
          ))}
          <Text className="text-caption text-text-muted">
            Accepted warnings are kept with this order. A print that looks blurry or off-colour
            because of one is not covered by the free reprint promise.
          </Text>
        </View>
      ) : null}

      {/* A hardbound book's cover and spine, as the shop will make and letter it. */}
      <CoverSpineRecord items={order.productionItems ?? []} title="Cover and spine" />

      {/* The colours the client named, beside what GRIDGO read from each file. */}
      <ExactColoursRecord items={order.productionItems ?? []} withFiles />

      {error ? <ErrorState label="Not recorded" body={error} /> : null}

      <View className="gap-3">
        <PrimaryButton
          label={signsApproval ? "Review sample" : "Approve & continue"}
          disabled={busy}
          onPress={() =>
            signsApproval
              ? router.push({ pathname: "/order/approve-sample", params: { orderId: order.id } })
              : setConfirmApprove(true)
          }
        />
        <SecondaryButton
          label="Request changes"
          disabled={busy}
          onPress={() =>
            router.push({
              pathname: "/order/request-changes",
              params: { orderId: order.id },
            })
          }
        />
      </View>

      <ConfirmDialog
        visible={confirmApprove}
        question={`Approve "${order.title}" for printing?`}
        body="This artwork goes out for supplier matching as it is. Anything you want changed has to be raised before you approve."
        confirmLabel="Approve & continue"
        cancelLabel="Not yet"
        busy={busy}
        onCancel={() => setConfirmApprove(false)}
        onConfirm={() => void approve()}
      />
    </View>
  );
}
