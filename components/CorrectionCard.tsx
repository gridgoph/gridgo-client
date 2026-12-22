import type { Href } from "expo-router";
import { useState } from "react";
import { Text, View } from "react-native";

import { ArtworkUploadCard } from "@/components/ArtworkUploadCard";
import { PrimaryButton } from "@/components/PrimaryButton";
import { ErrorState } from "@/components/ErrorState";
import { ArtworkRightsBox } from "@/components/legal/ArtworkRightsBox";
import { ProhibitedItemsNote } from "@/components/legal/ProhibitedItemsNote";
import { useArtworkUpload } from "@/hooks/useArtworkUpload";
import type { Order } from "@/lib/api";
import * as api from "@/lib/api";
import { isArtworkBusy } from "@/lib/artworkUpload";
import { userFacingError } from "@/lib/copy";
import { correctionReason } from "@/lib/orderHistory";
import { askedForProofChange } from "@/lib/orderState";
import { formatTimelineStamp } from "@/lib/relativeTime";
import { artworkRightsPayload, orderRightsScope, useArtworkRights } from "@/store/artworkRights";

type Props = {
  order: Order;
  onUpdated: (order: Order) => void;
  /** Opens a legal document, as `router.push`. */
  onOpen: (href: Href) => void;
};

/**
 * The QA correction loop.
 *
 * A rejection is a correction, never a dead end: the client sees exactly why
 * the file was turned back, replaces it, and the *same* order goes to QA
 * again — its history, quote and any payment untouched. A new job is never
 * started behind the client's back.
 */
export function CorrectionCard({ order, onUpdated, onOpen }: Props) {
  const artwork = useArtworkUpload();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // The client turned the proof down: nobody found anything wrong with the file.
  const asked = askedForProofChange(order);
  const reason = correctionReason(order);
  const requestedAt = reason ? order.correction?.requestedAt : null;
  const replacementReady = artwork.state.phase === "stored";
  const uploadBusy = isArtworkBusy(artwork.state);
  const rightsScope = orderRightsScope(order.id);
  const rightsAgreed = useArtworkRights((state) => state.agreed[rightsScope] === true);

  const resubmit = async () => {
    setBusy(true);
    setError(null);
    try {
      // Attach first, then send — Operations must never reopen a job whose
      // artwork has not landed.
      await artwork.attachTo(order.id, await artworkRightsPayload());
      const next = await api.transitionOrder(order.id, "submitted", {
        note: "Corrected artwork sent",
      });
      artwork.reset();
      onUpdated(next);
    } catch (e) {
      setError(
        userFacingError(
          e,
          "The corrected file did not go through. Your job is unchanged — try sending it again.",
        ),
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <View className="gap-5">
      <View className="gap-2">
        <Text className="text-h2 text-text-primary">{asked ? "Send your artwork again" : "Replace the artwork"}</Text>
        <Text className="text-body text-text-secondary">
          This is the same job — its history, price and any payment stay exactly as they are.{" "}
          {asked ? "Send your file again and Operations checks it before anything is printed." : "Send a corrected file and it goes back into the same queue."}
        </Text>
      </View>

      <View className="gg-panel gap-2">
        <Text className="text-caption text-text-muted">
          {asked ? "You asked for a change" : requestedAt
            ? `What Operations found · ${formatTimelineStamp(requestedAt)}`
            : "What Operations found"}
        </Text>
        <Text className="text-body-lg text-text-primary" selectable={Boolean(reason) && !asked}>
          {asked ? "Operations has your note about the proof. If the fix is in your file, change it first. If not, send the same file." : reason ??
            "Operations did not leave a note with this one. Message GRIDGO support to ask what to change before you re-send."}
        </Text>
        {order.artworkName ? (
          <Text className="text-caption text-text-muted">
            {asked ? "File you sent" : "File turned back"}: {order.artworkName}
          </Text>
        ) : null}
      </View>

      <ArtworkUploadCard
        state={artwork.state}
        onPick={() => void artwork.pick()}
        onRetry={() => void artwork.retry()}
        onCancel={artwork.cancel}
      />

      <ProhibitedItemsNote onOpen={onOpen} />

      {replacementReady ? <ArtworkRightsBox scope={rightsScope} onOpen={onOpen} disabled={busy} /> : null}

      {error ? <ErrorState label="Not sent" body={error} /> : null}

      <PrimaryButton
        label={
          busy
            ? "Sending…"
            : replacementReady
              ? "Send back to Operations"
              : asked ? "Choose your file" : "Choose a corrected file"
        }
        disabled={busy || uploadBusy || (replacementReady && !rightsAgreed)}
        onPress={() => {
          if (replacementReady) {
            void resubmit();
            return;
          }
          void artwork.pick();
        }}
      />
    </View>
  );
}
