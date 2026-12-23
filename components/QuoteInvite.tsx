import { View } from "react-native";
import { ActionHeading } from "@/components/ActionHeading";
import { SecondaryButton } from "@/components/SecondaryButton";

/**
 * "Need custom work?" — the way into a quote request from a
 * product a shop also lists at a set price (gridgo-api#226). Signage and 3D
 * printing are often one-off, so the listing price is not the only answer.
 */
export function QuoteInvite({ name, onPress }: { name: string; onPress: () => void }) {
  return (
    <View className="gg-card gap-3">
      <ActionHeading action="quote" title="Need custom work?" subtitle={`Compare up to three offers for ${name.toLowerCase()}.`} />
      <SecondaryButton label="Request a quote" onPress={onPress} />
    </View>
  );
}
