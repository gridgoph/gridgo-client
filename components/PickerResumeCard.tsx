import { useRouter } from "expo-router";
import { FileText, Receipt, X } from "lucide-react-native";
import { useEffect } from "react";
import { Text, View } from "react-native";

import { Pressable } from "@/components/Pressable";
import { useThemeColors } from "@/hooks/useTheme";
import { useServerNow } from "@/hooks/useVoucherClock";
import {
  FILES_RESUME_LINE,
  FILES_RESUME_TITLE,
  PICKER_RESUME_MAX_MS,
  payLeftLabel,
  receiptResumeLine,
  receiptStillDue,
  RECEIPT_RESUME_TITLE,
} from "@/lib/pickerResume";
import { serverClockKnown } from "@/lib/serverClock";
import { usePickerResume } from "@/store/pickerResume";

export type PickerResumeCardView = { kind: "receipt" | "files"; title: string; line: string };

/**
 * The step a closed run was on when Android ended it behind the picker
 * (gridgo-client#548), as Home's notice: read once per account, and for a
 * receipt only once GRIDGO confirms the order still waits on this client's
 * QR payment. Null when there is nothing to offer. It never navigates by
 * itself: a notification or a link opened at launch keeps its destination.
 */
export function usePickerResumeCard(): PickerResumeCardView | null {
  const owner = usePickerResume((state) => state.owner);
  const offer = usePickerResume((state) => state.offer);
  const order = usePickerResume((state) => state.offerOrder);
  const now = useServerNow(1000);
  const clockKnown = serverClockKnown();

  useEffect(() => {
    if (owner) void usePickerResume.getState().load();
  }, [owner]);

  const due = offer?.kind === "express_receipt" && order ? receiptStillDue(order, now, clockKnown) : null;
  const stale =
    offer !== null &&
    (offer.kind === "express_receipt" ? order !== null && due === null : now - offer.at > PICKER_RESUME_MAX_MS);

  // Paid, cancelled, moved, out of time, or simply too old: the record goes with the card.
  useEffect(() => {
    if (stale) void usePickerResume.getState().dismiss();
  }, [stale]);

  if (!offer || stale) return null;
  if (offer.kind === "express_files") return { kind: "files", title: FILES_RESUME_TITLE, line: FILES_RESUME_LINE };
  if (!due) return null;
  return { kind: "receipt", title: RECEIPT_RESUME_TITLE, line: receiptResumeLine(payLeftLabel(due.payBy, now, clockKnown)) };
}

/** One tap opens the exact step; the record is removed before it does. */
export function PickerResumeCard({ view }: { view: PickerResumeCardView }) {
  const colors = useThemeColors();
  const router = useRouter();
  const Icon = view.kind === "receipt" ? Receipt : FileText;

  const open = async () => {
    const record = await usePickerResume.getState().claim();
    if (!record) return;
    if (record.kind === "express_receipt") {
      router.push({ pathname: "/express/order/[id]", params: { id: record.orderId, receipt: "1" } });
      return;
    }
    router.push(record.planPreset ? { pathname: "/express", params: { plan: record.planPreset } } : "/express");
  };

  return (
    <View className="gg-card-flush flex-row items-center pl-4" testID="picker-resume-card" accessibilityLiveRegion="polite">
      <Icon size={24} color={colors.textPrimary} strokeWidth={2} aria-hidden />
      <Pressable
        onPress={() => void open()}
        accessibilityRole="button"
        accessibilityLabel={`${view.title}. ${view.line}`}
        className="gg-touch min-w-0 flex-1 justify-center px-3 py-3"
        style={({ pressed }) => (pressed ? { opacity: 0.6 } : undefined)}
      >
        <Text className="text-body-lg font-bold text-text-primary" numberOfLines={2}>
          {view.title}
        </Text>
        <Text className="text-caption text-text-secondary" numberOfLines={3}>
          {view.line}
        </Text>
      </Pressable>
      <Pressable
        onPress={() => void usePickerResume.getState().dismiss()}
        accessibilityRole="button"
        accessibilityLabel="Dismiss"
        className="gg-touch items-center justify-center"
        style={({ pressed }) => ({ width: 44, height: 44, opacity: pressed ? 0.6 : 1 })}
      >
        <X size={18} color={colors.textMuted} strokeWidth={2} />
      </Pressable>
    </View>
  );
}
