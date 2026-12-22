import { useState } from "react";
import { ScrollView, Text, View } from "react-native";

import { CheckboxRow } from "@/components/form/CheckboxRow";
import { PrimaryButton } from "@/components/PrimaryButton";
import { PrintSticker } from "@/components/PrintSticker";
import { Sheet } from "@/components/Sheet";
import { formatPhp, type DeliveryPinPreview } from "@/lib/api";
import { feeDifferenceDetail, feeDifferenceLine, ONE_CHANGE_WARNING, pinZoneLabel } from "@/lib/deliveryPin";
import { usePlatformSettings } from "@/store/platformSettings";

type Props = {
  address: string;
  receiver: string;
  notes: string;
  preview: DeliveryPinPreview;
  busy: boolean;
  error: string | null;
  onSave: () => void;
  onClose: () => void;
};

/** Mounted for one review only. A new price always needs a new acknowledgement. */
export function PinReview({ address, receiver, notes, preview, busy, error, onSave, onClose }: Props) {
  const [acknowledged, setAcknowledged] = useState(false);
  const settings = usePlatformSettings((state) => state.settings);
  const zone = pinZoneLabel(preview.zone, settings);
  const difference = preview.feeDifferenceMinor;
  const action = difference > 0 ? `Save and pay ${formatPhp(difference)}` : "Save new pin";
  return (
    <Sheet open title="Review pin" onClose={onClose} maxHeightRatio={0.9}>
      <ScrollView style={{ flexGrow: 0, flexShrink: 1 }} contentContainerClassName="gg-page gap-4 py-4">
        <View className="flex-row items-start gap-3">
          <PrintSticker name="pin" size={32} />
          <View className="min-w-0 flex-1 gap-1">
            <Text className="text-body-lg font-bold text-text-primary">{address}</Text>
            <Text className="text-body text-text-secondary">{receiver ? `Receiver: ${receiver}` : "You receive it"}</Text>
            {notes ? <Text className="text-caption text-text-secondary">{notes}</Text> : null}
          </View>
        </View>
        <View className="gg-panel gap-1">
          <Text className="text-caption text-text-secondary">
            {["Delivery", zone, formatPhp(preview.deliveryFeeMinor)].filter(Boolean).join(" · ")}
          </Text>
          <Text className="text-body-lg font-bold text-text-primary">{feeDifferenceLine(difference)}</Text>
          <Text className="text-body text-text-secondary">{feeDifferenceDetail(difference)}</Text>
        </View>
        <CheckboxRow
          checked={acknowledged}
          onChange={setAcknowledged}
          label="I understand this is my one pin change"
          hint={ONE_CHANGE_WARNING}
          disabled={busy}
        />
      </ScrollView>
      <View className="gg-page gap-2 pt-2">
        {error ? <Text accessibilityRole="alert" className="text-caption text-error">{error}</Text> : null}
        <PrimaryButton
          label={busy ? "Saving…" : action}
          onPress={() => { if (acknowledged && !busy) onSave(); }}
          disabled={!acknowledged || busy}
          busy={busy}
        />
      </View>
    </Sheet>
  );
}
