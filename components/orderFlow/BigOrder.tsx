import { RequestDate } from "./RequestDate";
import { minimumQuantity, quantityUnit } from "@/lib/serviceOptions";
import { Box, Check, FileText, MessageCircle, Store, X } from "lucide-react-native";
import { useState } from "react";
import { Modal, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { FormScreen } from "@/components/FormScreen";
import { useThemeColors } from "@/hooks/useTheme";
import type { Flow } from "@/hooks/useServiceOrder";
import type { BigOrderTrigger } from "@/lib/api";
import { type Job, jobSummary, orderedQuantity, validDate } from "@/lib/serviceOrder";
import { Action, artworkNames, Bar, ErrorLine, Mark } from "./Common";

export function BigNotice({ flow, hit }: { flow: Flow; hit: BigOrderTrigger }) {
  const close = () => flow.setTrigger(null);
  const c = useThemeColors();
  return (
    <Modal transparent onRequestClose={close} animationType="fade">
      <View className="flex-1 justify-center px-5 py-10" style={{ backgroundColor: c.scrim }}>
        <ScrollView
          style={{ flexGrow: 0 }}
          className="rounded-xl bg-slip-paper"
          contentContainerStyle={{ padding: 10, gap: 10 }}
        >
          <View className="gap-4 rounded-xl bg-action-yellow p-5">
            <View className="flex-row items-center gap-3">
              <Box size={24} color={c.actionYellowOn} />
              <Text className="flex-1 text-body-lg font-bold text-action-yellow-on">GRIDGO</Text>
              <Pressable
                accessibilityLabel="Close"
                accessibilityRole="button"
                onPress={close}
                className="gg-touch items-center justify-center rounded-pill bg-slip-paper"
              >
                <X color={c.actionYellowOn} />
              </Pressable>
            </View>
            <Text className="text-h1 font-bold text-action-yellow-on">This is a{"\n"}big order.</Text>
            <Text className="text-body text-action-yellow-on">
              {hit.orderedQuantity.toLocaleString()} {hit.limitUnit} is a lot to get right. So GRIDGO’s own team takes over
              and handles every detail for you.
            </Text>
            <View className="gap-4 rounded-card bg-slip-paper p-4">
              {(
                [
                  [FileText, "We check your file first", "Size, bleed and colours before printing"],
                  [Store, "Trusted shops, quality checked", "We inspect before it reaches you"],
                  [MessageCircle, "One price, one chat", "Your GRIDGO contact, Mon–Sat"],
                ] as const
              ).map(([Icon, title, line]) => (
                <View key={title} className="flex-row items-center gap-3">
                  <Icon size={21} color={c.actionYellowOn} />
                  <View className="flex-1">
                    <Text className="text-body font-bold text-action-yellow-on">{title}</Text>
                    <Text className="text-caption text-action-yellow-on">{line}</Text>
                  </View>
                </View>
              ))}
            </View>
          </View>
          <Pressable
            accessibilityRole="button"
            className="min-h-14 items-center justify-center rounded-card bg-action-yellow-on"
            onPress={() => {
              close();
              flow.go("big");
            }}
          >
            <Text className="text-body-lg font-bold text-action-yellow">Let GRIDGO handle it</Text>
          </Pressable>
          <Pressable accessibilityRole="button" className="min-h-11 items-center justify-center" onPress={close}>
            <Text className="text-body font-bold text-action-yellow-on">Lower my quantity</Text>
          </Pressable>
        </ScrollView>
      </View>
    </Modal>
  );
}

export function BigOrder({ flow, job }: { flow: Flow; job: Job }) {
  const [need, describe] = useState(flow.bigForm?.need ?? job.service.name + " " + jobSummary(job));
  const [qty, setQty] = useState(flow.bigForm?.qty ?? String(job.quantity));
  const [date, setDate] = useState(flow.bigForm?.date ?? "");
  const draft = { ...job, quantity: Number(qty) };
  const c = useThemeColors();
  return (
    <FormScreen
      contentContainerStyle={{ padding: 16, gap: 14 }}
      footer={
        <Bar>
          <ErrorLine text={flow.error} />
          <Action
            title="Send to GRIDGO"
            disabled={flow.busy || !need.trim() || !orderedQuantity(draft) || !validDate(date)}
            onPress={() => flow.submit({ target: "admin", date, need: need.trim() }, draft)}
          />
        </Bar>
      }
    >
      <View className="flex-row items-center gap-3">
        <Mark icon={Box} />
        <Text className="flex-1 text-h2 font-bold text-text-primary">GRIDGO will handle this order for you</Text>
      </View>
      <Text className="text-body text-text-secondary">
        Our team splits the job across shops, checks quality and delivers. You get one price and one chat.
      </Text>
      <Text className="text-body font-bold text-text-primary">What do you need?</Text>
      <TextInput className="gg-field px-3" accessibilityLabel="What do you need?" value={need} onChangeText={describe} />
      <View className="flex-row gap-3">
        <View className="flex-1 gap-2">
          <Text className="text-body font-bold text-text-primary">Quantity ({quantityUnit(job.service, draft.quantity)})</Text>
          <TextInput
            className="gg-field px-3"
            keyboardType="number-pad"
            accessibilityLabel="Quantity"
            maxLength={9}
            value={qty}
            onChangeText={(v) => setQty(v.replace(/\D/g, ""))}
          />
        </View>
        <View className="flex-1 gap-2">
          <Text className="text-body font-bold text-text-primary">Needed by</Text>
          <RequestDate label="Needed by" value={date} onChange={setDate} />
        </View>
      </View>
      {!orderedQuantity(draft) && (
        <ErrorLine text={draft.quantity < minimumQuantity(draft)
          ? "Enter at least " + minimumQuantity(draft) + "."
          : "Use a whole multiple of " + job.service.quantityStep + " and a readable file."} />
      )}
      {!!date && !validDate(date) && <ErrorLine text="Choose today or later." />}
      <Pressable
        accessibilityRole="button"
        className="flex-row items-center gap-2 rounded-card border border-outline bg-surface p-4"
        onPress={() => {
          flow.saveBigForm({ need, qty, date, original: job });
          flow.go("files");
        }}
      >
        <FileText color={c.ratingInk} size={20} />
        <Text className="flex-1 text-body font-bold text-text-primary">{artworkNames(job)}</Text>
        <Text className="text-body text-text-primary">Change</Text>
      </Pressable>
      <View className="gg-card gap-4">
        {[
          ["You send the request", "Takes a minute"],
          ["GRIDGO quotes you", "Mon–Sat, within working hours"],
          ["You agree and pay", "We manage the shops and delivery"],
        ].map(([title, line], i) => (
          <View key={title} className="flex-row gap-3">
            <View
              className={
                i ? "h-6 w-6 rounded-pill bg-outline" : "h-6 w-6 items-center justify-center rounded-pill bg-action-yellow"
              }
            >
              {!i && <Check size={14} color={c.actionYellowOn} />}
            </View>
            <View className="flex-1">
              <Text className="text-body font-bold text-text-primary">{title}</Text>
              <Text className="text-caption text-text-muted">{line}</Text>
            </View>
          </View>
        ))}
      </View>
    </FormScreen>
  );
}
