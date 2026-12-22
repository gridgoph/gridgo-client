import { useState } from "react";
import { Text, View } from "react-native";
import { Pressable } from "@/components/Pressable";

import { SamplePhotoField } from "@/components/approval/SamplePhotoField";
import { DangerButton } from "@/components/DangerButton";
import { CheckboxRow } from "@/components/form/CheckboxRow";
import { TextField } from "@/components/form/TextField";
import { PrimaryButton } from "@/components/PrimaryButton";
import { ChoiceList } from "@/components/sampleFirst/ChoiceList";
import { SecondaryButton } from "@/components/SecondaryButton";
import type { SampleBatch } from "@/lib/api";
import { useApproval } from "@/store/approval";
import { useSampleBatches } from "@/store/sampleBatches";

const REASON_MAX = 500;

/** The phone's photo of this sample, kept apart from any order's approval photo. */
export function sampleDecisionScope(batchId: string): string {
  return `sample-batch:${batchId}`;
}

/**
 * The client's answer to a sample that has arrived (gridgo-api#222).
 *
 * Approve is a tick and a photo of the sample in hand: together they are the
 * standard the batch is held to if anything is disputed later. Rejecting asks
 * what is wrong and what happens next — a new sample with the changes, or no
 * batch at all — because the API needs both and the client should choose
 * knowingly. A faulty sample is still refunded through its own order.
 */
export function SampleDecision({ batch, disabled = false }: { batch: SampleBatch; disabled?: boolean }) {
  const scope = sampleDecisionScope(batch.id);
  const photo = useApproval((state) => state.samplePhotos[scope]);
  const busy = useSampleBatches((state) => state.actionId === batch.id ? state.busy : null);
  const blocked = useSampleBatches((state) => state.busy != null) || disabled;
  const [acceptedPhoto, setAcceptedPhoto] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");
  const [next, setNext] = useState<"resample" | "cancel" | null>(null);

  const photoReady = photo?.phase === "stored" && Boolean(photo.fileId);
  const ticked = photoReady && photo.fileId === acceptedPhoto;
  const canApprove = ticked && !blocked;
  const canReject = reason.trim().length > 0 && next != null && !blocked;

  const approve = () => {
    if (!canApprove || !photo?.fileId) return;
    void useSampleBatches.getState().approve(batch.id, photo.fileId);
  };

  const reject = () => {
    if (!canReject || !next) return;
    void useSampleBatches.getState().reject(batch.id, reason.trim(), next);
  };

  if (rejecting) {
    return (
      <View className="gap-4">
        <Text className="text-body-lg font-bold text-text-primary" accessibilityRole="header">What needs fixing?</Text>
        <TextField
          value={reason}
          onChangeText={setReason}
          accessibilityLabel="What is wrong with the sample"
          placeholder="e.g. The print is too dark"
          multiline
          maxLength={REASON_MAX}
          editable={!blocked}
        />
        <Text className="text-body font-medium text-text-primary">What would you like to do?</Text>
        <ChoiceList
          label="What next"
          selected={next}
          onSelect={setNext}
          disabled={blocked}
          choices={[
            {
              value: "resample",
              label: "Order a new sample",
              note: "Revise the specs and pay for a new sample.",
            },
            { value: "cancel", label: "Cancel the batch", note: "No more copies will be printed." },
          ]}
        />
        {next === "cancel" ? (
          <DangerButton
            label={busy === "reject" ? "Sending…" : "Reject and cancel the batch"}
            disabled={!canReject}
            onPress={reject}
          />
        ) : (
          <SecondaryButton
            label={busy === "reject" ? "Sending…" : "Reject the sample"}
            disabled={!canReject}
            onPress={reject}
          />
        )}
        <Pressable
          disabled={busy != null}
          onPress={() => setRejecting(false)}
          accessibilityRole="button"
          className="gg-touch items-center justify-center"
          style={({ pressed }) => (pressed ? { opacity: 0.6 } : undefined)}
        >
          <Text className="text-button text-text-secondary">Back to approving</Text>
        </Pressable>
        <Text className="text-caption text-text-secondary">
          For a refund, report the fault on the sample order.
        </Text>
      </View>
    );
  }

  return (
    <View className="gap-4">
      <Text className="text-body text-text-secondary">
        Your photo sets the standard for the batch you approve.
      </Text>

      <SamplePhotoField scope={scope} disabled={blocked} />

      <CheckboxRow
        checked={ticked}
        onChange={(value) => setAcceptedPhoto(value && photoReady ? photo.fileId : null)}
        label="This sample is right. Make my batch to match it."
        disabled={blocked || !photoReady}
      />

      <View className="gap-2">
        <PrimaryButton
          label={busy === "approve" ? "Approving…" : "Approve the sample"}
          disabled={!canApprove}
          onPress={approve}
        />
        {photoReady ? (
          <Text className="text-center text-caption text-text-secondary" accessibilityLiveRegion="polite">
            {!ticked ? "Tick the box to approve." : "You can order the batch next."}
          </Text>
        ) : null}
      </View>

      <SecondaryButton label="Something is wrong" disabled={blocked} onPress={() => setRejecting(true)} />
    </View>
  );
}
