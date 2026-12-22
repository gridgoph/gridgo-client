import { Check, ChevronDown, ChevronRight } from "lucide-react-native";
import { useCallback, useEffect, useRef, useState } from "react";
import { Text, View } from "react-native";
import { ActionHeading } from "@/components/ActionHeading";
import { Pressable } from "@/components/Pressable";
import { useFocusEffect, useLocalSearchParams, useRouter, type Href } from "expo-router";

import { ArtworkUploadCard } from "@/components/ArtworkUploadCard";
import { FormScreen } from "@/components/FormScreen";
import { PrintSticker } from "@/components/PrintSticker";
import { PrimaryButton } from "@/components/PrimaryButton";
import { FormField } from "@/components/form/FormField";
import { TextField } from "@/components/form/TextField";
import { useArtworkUpload } from "@/hooks/useArtworkUpload";
import { useThemeColors } from "@/hooks/useTheme";
import * as api from "@/lib/api";
import { isArtworkBusy } from "@/lib/artworkUpload";
import { GRIDGO_OFFICE_LABEL } from "@/lib/gridgoOffice";
import {
  QUOTE_LIMITS,
  QUOTE_PRODUCT_TYPES,
  checkQuoteBrief,
  isQuotedProduct,
  quoteErrorMessage,
  quoteHref,
} from "@/lib/quoteRequests";
import { deliveryChoice } from "@/lib/requestFulfilment";
import { useJobFulfilment } from "@/store/jobFulfilment";
import { useQuoteBrief } from "@/store/quoteBrief";

/**
 * Request a quote for custom signage or 3D printing (gridgo-api#226).
 *
 * The file comes first, because it is what Operations shows the shops. Then
 * the few facts a shop needs to price the job, and where it is going. There is
 * no deadline: an event date may be given for information, and each option
 * then says whether it is ready before it.
 */
export default function NewQuoteScreen() {
  const router = useRouter();
  const colors = useThemeColors();
  const { productType } = useLocalSearchParams<{ productType?: string }>();
  const draft = useQuoteBrief((state) => state.draft);
  const errors = useQuoteBrief((state) => state.errors);
  const busy = useQuoteBrief((state) => state.busy);
  const sendError = useQuoteBrief((state) => state.error);
  const setField = useQuoteBrief((state) => state.set);
  const artwork = useArtworkUpload();
  const choice = useJobFulfilment((state) => state.choice);
  const [extrasOpen, setExtrasOpen] = useState(false);
  const [defaultPlace, setDefaultPlace] = useState<api.ClientAddress | null>(null);

  // A fresh brief and a fresh delivery answer on every visit.
  useEffect(() => {
    useQuoteBrief.getState().start(isQuotedProduct(productType) ? (productType as string) : "");
    useJobFulfilment.getState().clear();
  }, [productType]);

  // The file the card holds is the brief's reference once GRIDGO stores it.
  const storedFileId = artwork.state.phase === "stored" ? artwork.state.fileId : null;
  useEffect(() => {
    setField("referenceFileId", storedFileId);
  }, [setField, storedFileId]);

  // Delivery starts on the client's default address, as the order flow does.
  useFocusEffect(
    useCallback(() => {
      let live = true;
      void api
        .listAddresses()
        .then((list) => {
          if (live) setDefaultPlace(list.find((address) => address.isDefault) ?? list[0] ?? null);
        })
        .catch(() => undefined);
      return () => {
        live = false;
      };
    }, []),
  );

  const fulfilment: api.RequestFulfilment | null =
    choice ??
    (defaultPlace
      ? deliveryChoice({
          lat: defaultPlace.point.lat,
          lng: defaultPlace.point.lng,
          label: defaultPlace.addressLine || defaultPlace.label,
        })
      : null);
  const chooseFulfilment = () => {
    router.push({ pathname: "/request/fulfilment", params: { purpose: "quote" } });
  };

  const scroll = useRef<{ scrollTo?: (opts: { y: number; animated?: boolean }) => void }>(null);
  const send = async () => {
    const store = useQuoteBrief.getState();
    if (store.busy) return;
    store.setError(null);
    const { errors: found, brief } = checkQuoteBrief(store.draft);
    store.setErrors(fulfilment ? found : { ...found, fulfilment: "Choose delivery or pick-up." });
    if (!brief || !fulfilment) {
      if (found.notes || found.budget || found.eventDate) setExtrasOpen(true);
      store.setError("Check the fields marked above.");
      // The file is asked for first, out of view from the button.
      if (found.referenceFileId) scroll.current?.scrollTo?.({ y: 0, animated: true });
      return;
    }
    store.setBusy(true);
    try {
      const request = await api.createQuoteRequest({
        ...brief,
        fulfillmentMode: fulfilment.fulfillmentMode,
        ...(fulfilment.fulfillmentMode === "delivery" && fulfilment.dropoff ? { dropoff: fulfilment.dropoff } : {}),
      });
      artwork.reset();
      useJobFulfilment.getState().clear();
      router.replace(quoteHref(request.id) as Href);
    } catch (error) {
      useQuoteBrief.getState().setError(quoteErrorMessage(error, "GRIDGO could not send your quote request. Try again."));
    } finally {
      useQuoteBrief.getState().setBusy(false);
    }
  };

  return (
    <FormScreen scrollRef={scroll}>
      <View className="gg-page gap-5 pb-8 pt-3">
        <ActionHeading
          action="quote"
          title="Request a quote"
          subtitle="Compare up to three offers before paying."
        />

        <View className="gap-2">
          <ArtworkUploadCard
            reference
            state={artwork.state}
            onPick={() => void artwork.pick()}
            onRetry={() => void artwork.retry()}
            onCancel={artwork.cancel}
          />
          {errors.referenceFileId ? (
            <Text accessibilityLiveRegion="polite" className="text-caption text-error">{errors.referenceFileId}</Text>
          ) : null}
        </View>

        <View className="gap-4">
          <FormField label="Product type" error={errors.productType}>
            <View className="gap-3" accessibilityRole="radiogroup" accessibilityLabel="Product type">
              {QUOTE_PRODUCT_TYPES.map((type) => (
                <RadioCard
                  key={type.code}
                  title={type.name}
                  body={type.hint}
                  selected={draft.productType === type.code}
                  onPress={() => setField("productType", type.code)}
                />
              ))}
            </View>
          </FormField>

          <FormField label="What is it for?" error={errors.use}>
            <TextField
              value={draft.use}
              onChangeText={(value) => setField("use", value)}
              placeholder="Shop front sign, architecture model"
              accessibilityLabel="What is it for?"
              maxLength={QUOTE_LIMITS.use}
            />
          </FormField>

          <FormField label="Indoor or outdoor" error={errors.placement}>
            <View className="flex-row gap-3" accessibilityRole="radiogroup" accessibilityLabel="Indoor or outdoor">
              {(["indoor", "outdoor"] as const).map((placement) => (
                <View key={placement} className="flex-1">
                  <RadioCard
                    title={placement === "indoor" ? "Indoor" : "Outdoor"}
                    selected={draft.placement === placement}
                    onPress={() => setField("placement", placement)}
                  />
                </View>
              ))}
            </View>
          </FormField>

          <View className="flex-row flex-wrap gap-3">
            <View style={{ flexGrow: 2, flexBasis: 112 }}>
              <FormField label="Size" error={errors.size}>
                <TextField
                  value={draft.size}
                  onChangeText={(value) => setField("size", value)}
                  placeholder="2 x 6 ft"
                  accessibilityLabel="Size"
                  maxLength={QUOTE_LIMITS.size}
                />
              </FormField>
            </View>
            <View style={{ flexGrow: 1, flexBasis: 112 }}>
              <FormField label="Quantity" error={errors.quantity}>
                <TextField
                  value={draft.quantity}
                  onChangeText={(value) => setField("quantity", value)}
                  accessibilityLabel="Quantity"
                  keyboardType="number-pad"
                  maxLength={6}
                />
              </FormField>
            </View>
          </View>
        </View>

        <FormField
          label="How it reaches you"
          error={fulfilment ? null : errors.fulfilment}
        >
          <Pressable
            onPress={chooseFulfilment}
            accessibilityRole="button"
            accessibilityLabel={`${fulfilmentLine(fulfilment)}. Change`}
            className="gg-card-flush gg-touch flex-row items-center gap-3 p-4"
            style={({ pressed }) => (pressed ? { opacity: 0.7 } : undefined)}
          >
            <PrintSticker name={fulfilment?.fulfillmentMode === "pickup" ? "bag" : "pin"} size={28} />
            <Text className="min-w-0 flex-1 text-body text-text-primary">
              {fulfilmentLine(fulfilment)}
            </Text>
            {fulfilment ? <Text className="text-caption text-text-secondary">Change</Text> : null}
            <ChevronRight size={16} color={colors.textMuted} strokeWidth={2} aria-hidden />
          </Pressable>
        </FormField>

        <View className="gap-3">
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ expanded: extrasOpen }}
            accessibilityLabel="Notes, budget and event date"
            className="gg-touch flex-row items-center gap-2"
            onPress={() => setExtrasOpen((open) => !open)}
          >
            <View className="min-w-0 flex-1">
              <Text className="text-body font-bold text-text-primary">Notes, budget and event date</Text>
              <Text className="text-caption text-text-secondary">
                {errors.notes || errors.budget || errors.eventDate ? "Check these details" :
                  draft.notes || draft.budget || draft.eventDate ? "Details added" : "Optional"}
              </Text>
            </View>
            <ChevronDown aria-hidden color={colors.textSecondary} size={20} style={{ transform: [{ rotate: extrasOpen ? "180deg" : "0deg" }] }} />
          </Pressable>
          {extrasOpen ? (
            <View className="gap-4">
              <FormField label="Notes" optional error={errors.notes}>
                <TextField
                  value={draft.notes}
                  onChangeText={(value) => setField("notes", value)}
                  placeholder="Colours, finish, how it is mounted"
                  accessibilityLabel="Notes"
                  multiline
                  multilineMinHeight={80}
                  maxLength={QUOTE_LIMITS.notes}
                />
              </FormField>

              <FormField
                label="Budget in pesos"
                optional
                error={errors.budget}
              >
                <TextField
                  value={draft.budget}
                  onChangeText={(value) => setField("budget", value)}
                  placeholder="5,000"
                  accessibilityLabel="Budget in pesos"
                  keyboardType="decimal-pad"
                />
              </FormField>

              <FormField
                label="Event date"
                optional
                error={errors.eventDate}
                helper="Each offer shows whether it can be ready in time."
              >
                <TextField
                  value={draft.eventDate}
                  onChangeText={(value) => setField("eventDate", value)}
                  placeholder="YYYY-MM-DD"
                  accessibilityLabel="Event date"
                  autoCapitalize="none"
                  keyboardType="numbers-and-punctuation"
                  maxLength={10}
                />
              </FormField>
            </View>
          ) : null}
        </View>

        <View className="gap-2">
          <PrimaryButton
            label={busy ? "Sending…" : "Send quote request"}
            onPress={() => void send()}
            disabled={busy || isArtworkBusy(artwork.state)}
          />
          {sendError ? (
            <Text className="text-center text-caption text-error" accessibilityLiveRegion="polite">
              {sendError}
            </Text>
          ) : null}
        </View>
      </View>
    </FormScreen>
  );
}

function fulfilmentLine(choice: api.RequestFulfilment | null): string {
  if (!choice) return "Choose delivery or pick-up";
  if (choice.fulfillmentMode === "pickup") return `Pick up at ${GRIDGO_OFFICE_LABEL}`;
  return `Deliver to ${choice.dropoff?.label || "your pin"}`;
}

/** One answer of a short choice. The check also identifies the selection without colour. */
function RadioCard({
  title,
  body,
  selected,
  onPress,
}: {
  title: string;
  body?: string;
  selected: boolean;
  onPress: () => void;
}) {
  const colors = useThemeColors();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ selected, checked: selected }}
      accessibilityLabel={body ? `${title}. ${body}` : title}
      className={
        selected
          ? "gg-card-flush gg-touch flex-row items-center gap-3 border-2 border-action-yellow bg-action-yellow-soft px-3 py-2.5"
          : "gg-card-flush gg-touch flex-row items-center gap-3 border-2 border-outline-subtle px-3 py-2.5"
      }
      style={({ pressed }) => (pressed ? { opacity: 0.85 } : undefined)}
    >
      <View className="min-w-0 flex-1 gap-1">
        <Text className="text-body font-bold text-text-primary">{title}</Text>
        {body ? <Text className="text-caption text-text-secondary">{body}</Text> : null}
      </View>
      <View
        className={
          selected
            ? "h-6 w-6 items-center justify-center rounded-pill bg-action-yellow"
            : "h-6 w-6 rounded-pill border-2 border-outline"
        }
        aria-hidden
      >
        {selected ? <Check size={14} color={colors.actionYellowOn} strokeWidth={3} /> : null}
      </View>
    </Pressable>
  );
}
