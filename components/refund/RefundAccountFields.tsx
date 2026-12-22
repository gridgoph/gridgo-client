import { Check, Plus } from "lucide-react-native";
import { Image, Pressable, Text, View } from "react-native";

import { FormField } from "@/components/form/FormField";
import { OptionPicker } from "@/components/form/OptionPicker";
import { TextField } from "@/components/form/TextField";
import { PrintSticker } from "@/components/PrintSticker";
import { SecondaryButton } from "@/components/SecondaryButton";
import { UploadBar, useSlowCheck } from "@/components/upload/UploadBar";
import { useThemeColors } from "@/hooks/useTheme";
import { uploadStage, uploadStageLine } from "@/lib/upload/policy";
import { WhyWeAsk } from "@/components/legal/WhyWeAsk";
import { MAX_ACCOUNT_NAME, REFUND_PROVIDERS, REFUND_QR_MAX_MIB } from "@/lib/refunds";
import type { RefundProvider } from "@/lib/api";
import { useRefundDraft } from "@/store/refundDraft";

/**
 * Where the refund goes: the client's own receiving QR, which wallet it is,
 * the name on it, and their word that it is theirs.
 *
 * Operations pays by scanning this QR from GRIDGO's wallet and checks the
 * name the wallet shows against the one typed here, so the name is asked for
 * as it appears in the wallet, not as the client's display name.
 */
export function RefundAccountFields({ disabled = false }: { disabled?: boolean }) {
  const colors = useThemeColors();
  const qr = useRefundDraft((state) => state.qr);
  const provider = useRefundDraft((state) => state.provider);
  const owned = useRefundDraft((state) => state.ownershipConfirmed);
  const pickQr = useRefundDraft((state) => state.pickQr);
  const setProvider = useRefundDraft((state) => state.setProvider);
  const setOwned = useRefundDraft((state) => state.setOwnershipConfirmed);

  const retryQr = useRefundDraft((state) => state.retryQr);
  const sending = qr?.phase === "sending";
  const qrStage = uploadStage(qr?.progress);
  const qrSlow = useSlowCheck(sending && qrStage === "checking");

  return (
    <View className="gap-5">
      <View className="gap-2">
        {!qr ? (
          <Pressable
            onPress={() => void pickQr()}
            disabled={disabled}
            accessibilityRole="button"
            accessibilityLabel="Upload receiving QR"
            accessibilityHint="Choose a screenshot from your bank or wallet’s Receive money screen."
            className="flex-row items-center gap-3 rounded-card border border-action-yellow-rule bg-action-yellow-wash p-4 active:opacity-70"
          >
            <PrintSticker name="wallet" size={44} />
            <View className="min-w-0 flex-1 gap-1">
              <Text className="text-body-lg font-bold text-text-primary">Upload receiving QR</Text>
              <Text className="text-caption text-text-secondary">Choose your bank or wallet’s “Receive money” screenshot.</Text>
            </View>
            <View className="h-8 w-8 items-center justify-center rounded-full bg-action-yellow">
              <Plus size={21} color={colors.actionYellowOn} aria-hidden />
            </View>
          </Pressable>
        ) : (
          <View className="gg-card gap-3">
            {qr.localUri && qr.phase !== "failed" ? (
              <Image
                source={{ uri: qr.localUri }}
                accessibilityLabel="Your receiving QR"
                resizeMode="contain"
                style={{ width: "100%", height: 156 }}
              />
            ) : null}
            {sending ? (
              <>
                <Text className="text-caption text-text-secondary" accessibilityLiveRegion="polite">
                  {uploadStageLine(qrStage, qr.progress, { slow: qrSlow, noun: "QR" })}
                </Text>
                <UploadBar stage={qrStage} progress={qr.progress} />
              </>
            ) : qr.phase === "stored" ? (
              <View className="flex-row items-center gap-2">
                <Check size={16} color={colors.success} strokeWidth={2.5} aria-hidden />
                <Text className="flex-1 text-body text-text-primary">Receiving QR uploaded</Text>
              </View>
            ) : (
              <>
                <Text className="text-body text-error" accessibilityLiveRegion="polite">{qr.error || "QR upload failed."}</Text>
                {qr.localUri ? (
                  <SecondaryButton label="Send the same QR again" disabled={disabled} onPress={retryQr} />
                ) : null}
              </>
            )}
            {!sending ? (
              <SecondaryButton label="Choose a different QR" disabled={disabled} onPress={() => void pickQr()} />
            ) : null}
          </View>
        )}
        {qr?.phase !== "stored" ? (
          <Text className="text-caption text-text-secondary">JPEG, PNG or WebP · Up to {REFUND_QR_MAX_MIB} MB</Text>
        ) : null}
        <WhyWeAsk>Private to you and GRIDGO Operations for this refund.</WhyWeAsk>
      </View>

      <FormField label="Wallet or bank">
        <OptionPicker
          title="Which wallet is this QR for?"
          accessibilityLabel="Wallet or bank"
          value={provider ?? ""}
          options={REFUND_PROVIDERS}
          onChange={(value) => setProvider(value as RefundProvider)}
          placeholder="Choose GCash, Maya or bank"
          disabled={disabled}
        />
      </FormField>

      <FormField
        label="Name on the account"
        helper="Use the name shown in your wallet or bank app."
      >
        <AccountNameField disabled={disabled} />
      </FormField>

      <Pressable
        onPress={() => setOwned(!owned)}
        disabled={disabled}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: owned, disabled }}
        accessibilityLabel="This receiving account is mine"
        className="gg-touch flex-row items-start gap-3 py-1"
      >
        <View
          className={
            owned
              ? "mt-0.5 h-6 w-6 items-center justify-center rounded-sm bg-accent"
              : "mt-0.5 h-6 w-6 items-center justify-center rounded-sm border border-outline bg-surface"
          }
        >
          {owned ? <Check size={16} color={colors.accentOn} strokeWidth={2.5} /> : null}
        </View>
        <View className="min-w-0 flex-1 gap-1">
          <Text className="text-body text-text-primary">This receiving account is mine</Text>
          <Text className="text-caption text-text-muted">
            Refunds go only to the person who paid.
          </Text>
        </View>
      </Pressable>
    </View>
  );
}

/**
 * The only part of the form a typed letter redraws (finding C8): it alone
 * reads the name, and the screens around it read only its verdict
 * (`accountNameProblem`). When the whole refund screen redrew for each key, a
 * name typed at 80 ms a key kept only its first letter on the web build — the
 * loss gridgo-rider#251 fixed for the receiver's name.
 */
function AccountNameField({ disabled }: { disabled: boolean }) {
  const accountName = useRefundDraft((state) => state.accountName);
  const setAccountName = useRefundDraft((state) => state.setAccountName);
  return (
    <TextField
      value={accountName}
      onChangeText={setAccountName}
      placeholder="Juan D. Dela Cruz"
      accessibilityLabel="Name on the account"
      autoCapitalize="words"
      maxLength={MAX_ACCOUNT_NAME}
      editable={!disabled}
    />
  );
}
