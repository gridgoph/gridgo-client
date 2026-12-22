import { useEffect } from "react";

import { PrintSticker } from "@/components/PrintSticker";
import { Text, View } from "react-native";
import { SecondaryButton } from "@/components/SecondaryButton";

import { ApprovalReviewList } from "@/components/approval/ApprovalReviewList";
import { SignaturePreview } from "@/components/approval/SignaturePreview";
import { CheckboxRow } from "@/components/form/CheckboxRow";
import type { ApprovalMethod, CartLineRecord } from "@/lib/api";
import {
  type ApprovalReviewItem,
  APPROVAL_MEANING,
  APPROVAL_STATEMENT,
  cartLineReview,
  DRAWN_REASON,
} from "@/lib/approvalProof";
import type { Signature } from "@/lib/signature";
import { lineAttachments } from "@/lib/artworkAttachments";
import type { ApprovalStatus } from "@/store/approval";
import { useArtworkAttachments } from "@/store/artworkAttachments";

type Props = {
  method: ApprovalMethod;
  status: ApprovalStatus;
  signature: Signature | null;
  /** One tap: tick or untick "I approve this order". */
  onTap: (approved: boolean) => void;
  /** Drawn: open the page the client signs on. */
  onSign: () => void;
  error: string | null;
  disabled?: boolean;
} & ({ lines: CartLineRecord[]; items?: never } | { items: ApprovalReviewItem[]; lines?: never });

/**
 * The basket's approval, the last thing above Place order (gridgo-client#248).
 *
 * It restates what is being approved — every item's quantity, options,
 * size, artwork and warnings — then asks for the approval GRIDGO requires:
 * one tap for a standard product, a hand-drawn signature for custom
 * merchandise. Neither control is yellow; the order's one primary action is
 * still Place order, which sends the approval with the payment.
 */
export function CheckoutApproval({ method, lines, items, status, signature, onTap, onSign, error, disabled = false }: Props) {
  const given = status === "given";
  // The files by the names the client gave them, read once and shared with the artwork step.
  const files = useArtworkAttachments((state) => state.files);
  const fileIds = (lines ?? []).flatMap((line) =>
    lineAttachments(line).flatMap((entry) => (entry.kind === "file" ? [entry.fileId] : [])),
  );
  useEffect(() => {
    for (const fileId of fileIds) void useArtworkAttachments.getState().readFile(fileId);
  }, [fileIds.join(" ")]); // eslint-disable-line react-hooks/exhaustive-deps
  const names = Object.fromEntries(fileIds.map((fileId) => [fileId, files[fileId]?.originalFilename]));

  return (
    <View className="gap-3">
      <View className="gg-card gap-2">
        <ApprovalReviewList items={items ?? lines.map((line) => cartLineReview(line, names))} />
      </View>

      <Text className="text-caption text-text-secondary">{APPROVAL_MEANING}</Text>

      {status === "stale" ? (
        <Text className="text-caption text-warning" accessibilityRole="alert">
          Your order changed after you approved it. Check it again and approve this version.
        </Text>
      ) : null}

      {method === "one_tap" ? (
        <CheckboxRow
          checked={given}
          onChange={onTap}
          disabled={disabled}
          label={APPROVAL_STATEMENT}
          hint="Includes these options, files and accepted warnings."
        />
      ) : (
        <View className="gap-3">
          <Text className="text-caption text-text-muted">{DRAWN_REASON}</Text>
          {given && signature ? (
            <View className="gap-2">
              <SignaturePreview signature={signature} />
              <Text className="text-caption text-text-secondary">
                Signed: &quot;{APPROVAL_STATEMENT}&quot;. It is sent with your order.
              </Text>
            </View>
          ) : null}
          <SecondaryButton
            label={given ? "Sign again" : "Sign to approve"}
            accessibilityLabel={given ? "Sign again" : "Sign to approve this order"}
            icon={<PrintSticker name="signature" size={26} />}
            disabled={disabled}
            onPress={onSign}
          />
        </View>
      )}

      {error ? (
        <Text className="text-caption text-error" accessibilityRole="alert">
          {error}
        </Text>
      ) : null}
    </View>
  );
}
