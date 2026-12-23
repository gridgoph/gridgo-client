import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { PrintSticker } from "@/components/PrintSticker";
import { useCallback, useRef, useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { SecondaryButton } from "@/components/SecondaryButton";
import { PrimaryButton } from "@/components/PrimaryButton";

import { ApprovalReviewList } from "@/components/approval/ApprovalReviewList";
import { SamplePhotoField } from "@/components/approval/SamplePhotoField";
import { OrderDocumentState } from "@/components/OrderDocumentState";
import { SignaturePreview } from "@/components/approval/SignaturePreview";
import { Screen } from "@/components/Screen";
import { SkeletonLine, SkeletonList } from "@/components/Skeleton";
import { isProofApprovalState } from "@/lib/orderState";
import { useSession } from "@/store/session";
import * as api from "@/lib/api";
import {
  approvalDevice,
  approvalErrorMessage,
  approvalIsStale,
  approvalRefusalCode,
  APPROVAL_STATEMENT,
  SAMPLE_PHOTO_REASON,
  snapshotReview,
} from "@/lib/approvalProof";
import { userFacingError } from "@/lib/copy";
import { approvalStatus, sampleApprovalScope, useApproval } from "@/store/approval";

/**
 * Approving the sample (gridgo-client#248; gridgo-api
 * `docs/APPROVAL_PROOF_API.md`, "Received-sample approval").
 *
 * The order is in its proof step. Approving sends it out for matching exactly
 * as it is, so the screen first restates what is being approved — GRIDGO's
 * current review of the order, never the phone's idea of it — then takes a
 * photo of the sample the client received and their signature. Both are
 * required: GRIDGO records them together with that review's fingerprint, and
 * a change to the order after this point needs a new signature and photo.
 */
export default function ApproveSampleScreen() {
  const { orderId } = useLocalSearchParams<{ orderId?: string }>();
  const owner = useSession((state) => state.user?.id);
  if (!orderId) {
    return <OrderDocumentState illustration="sample" title="Incomplete sample link" body="Choose an order to review its sample." />;
  }
  return <SampleReview key={JSON.stringify([owner, orderId])} orderId={orderId} owner={owner} />;
}

type Review =
  | { kind: "loading" | "closed" }
  | { kind: "error"; message: string; inaccessible?: boolean }
  | { kind: "ready"; version: string; items: ReturnType<typeof snapshotReview> };

function SampleReview({ orderId, owner }: { orderId: string; owner?: string }) {
  const router = useRouter();
  const scope = sampleApprovalScope(orderId);
  const [review, setReview] = useState<Review>({ kind: "loading" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sequence = useRef(0);
  const sending = useRef(false);
  const draft = useApproval((state) => state.drafts[scope]);
  const photo = useApproval((state) => state.samplePhotos[scope]);

  const load = useCallback(async () => {
    const at = ++sequence.current;
    setReview({ kind: "loading" });
    try {
      // A proof read is available even after checkout. The order determines
      // whether the customer still has a sample decision to make.
      const order = await api.getOrder(orderId);
      if (at !== sequence.current) return;
      if (!isProofApprovalState(order.state) || !order.approvalProof) {
        useApproval.getState().withdraw(scope);
        setReview({ kind: "closed" });
        return;
      }
      const proof = await api.getApprovalProof(orderId);
      if (at !== sequence.current) return;
      const version = proof.review.snapshotSha256;
      const items = snapshotReview(proof.review.snapshot);
      if (!version || !items.length) {
        setReview({ kind: "error", message: "There are no print details to review yet. Check the order or try again." });
        return;
      }
      const held = useApproval.getState();
      const ink = held.drafts[scope];
      const storedPhoto = held.samplePhotos[scope];
      if ((ink && ink.reviewed !== version) || (storedPhoto && storedPhoto.reviewed !== version)) {
        held.withdraw(scope);
        setError("This order changed. Check the details, add a new photo and sign again.");
      }
      setReview({ kind: "ready", version, items });
    } catch (e) {
      if (at !== sequence.current) return;
      setReview({
        kind: "error",
        inaccessible: e instanceof api.ApiError && (e.status === 403 || e.status === 404),
        message: userFacingError(e, "Check your connection and try again."),
      });
    }
  }, [orderId, scope]);

  useFocusEffect(
    useCallback(() => {
      void load();
      return () => { sequence.current++; };
    }, [load]),
  );

  if (review.kind === "loading") {
    return (
      <Screen edges={["left", "right", "bottom"]}>
        <View className="gg-page gap-4 pt-4">
          <SkeletonLine width="w-3/5" />
          <SkeletonList count={2} />
        </View>
      </Screen>
    );
  }
  if (review.kind === "error") {
    return (
      <OrderDocumentState
        orderId={review.inaccessible ? undefined : orderId}
        illustration="sample"
        title="Sample unavailable"
        body={review.message}
        onRetry={review.inaccessible ? undefined : () => void load()}
      />
    );
  }
  if (review.kind !== "ready") {
    return (
      <OrderDocumentState
        orderId={orderId}
        illustration="sample"
        title="No sample to approve"
        body="Check your order for the latest status and next steps."
      />
    );
  }

  const { version, items } = review;
  const signed = approvalStatus(draft, "drawn", version) === "given";
  const photoReady = photo?.reviewed === version && photo.phase === "stored" && Boolean(photo.fileId);
  const ready = signed && photoReady;

  const approve = async () => {
    if (!ready || sending.current || !photo?.fileId) return;
    const at = sequence.current;
    const current = () => at === sequence.current && useSession.getState().user?.id === owner;
    if (!current()) return;
    sending.current = true;
    setBusy(true);
    setError(null);
    try {
      const approval: api.ApprovalBody = {
        accepted: true,
        method: "drawn",
        signatureFileId: await useApproval.getState().signatureFileId(scope),
        samplePhotoFileId: photo.fileId,
        expectedSnapshotSha256: version,
        device: await approvalDevice(),
      };
      if (!current()) return;
      const held = useApproval.getState();
      if (held.drafts[scope] !== draft || held.samplePhotos[scope] !== photo) {
        await load();
        return;
      }
      await api.transitionOrder(orderId, "approved_for_matching", { note: "Approved by client", approval });
      if (!current()) return;
      useApproval.getState().withdraw(scope);
      router.back();
    } catch (e) {
      if (!current()) return;
      const code = approvalRefusalCode(e);
      if (approvalIsStale(code) || code === "sample_approval_not_allowed") {
        useApproval.getState().withdraw(scope);
        setError("This order changed. Check the details, add a new photo and sign again.");
        await load();
        return;
      }
      setError(approvalErrorMessage(code) ?? userFacingError(e, "Couldn’t save your approval. Try again."));
    } finally {
      sending.current = false;
      setBusy(false);
    }
  };

  return (
    <Screen edges={["left", "right", "bottom"]}>
      <ScrollView contentContainerClassName="gg-page gap-5 pb-8 pt-4">
        <View className="gg-card">
          <ApprovalReviewList items={items} />
        </View>
        {error ? <Text className="text-body text-error" accessibilityRole="alert">{error}</Text> : null}
        <View className="gap-3">
          <Text className="text-h3 text-text-primary" accessibilityRole="header">Does your sample match?</Text>
          <Text className="text-body text-text-secondary">{SAMPLE_PHOTO_REASON}</Text>
          <SamplePhotoField scope={scope} reviewed={version} disabled={busy} />
          {signed && draft?.signature ? (
            <View className="gap-1">
              <SignaturePreview signature={draft.signature} />
              <Text className="text-caption text-text-secondary">Signed “{APPROVAL_STATEMENT}”</Text>
            </View>
          ) : null}
          <SecondaryButton
            icon={<PrintSticker name="signature" size={26} />}
            label={signed ? "Sign again" : "Sign to approve"}
            disabled={busy}
            tall
            onPress={() => {
              setError(null);
              router.push({ pathname: "/approval/sign", params: { scope, reviewed: version } });
            }}
          />
        </View>
        <Text className="text-caption text-text-secondary" accessibilityLiveRegion="polite">
          {ready
            ? "Approval sends these print details for shop matching."
            : photo?.phase === "sending"
              ? "Wait for your photo to finish uploading."
              : !photoReady && !signed
                ? "Add a photo and sign to continue."
                : !photoReady ? "Add a photo of the sample to approve." : "Sign to approve this version."}
        </Text>
        <PrimaryButton
          label={busy ? "Approving…" : "Approve & continue"}
          accessibilityLabel="Approve and continue"
          accessibilityHint="Sends this order for shop matching."
          disabled={!ready || busy}
          busy={busy}
          onPress={() => void approve()}
        />
      </ScrollView>
    </Screen>
  );
}
