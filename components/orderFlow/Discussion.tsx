import { RequestDate } from "./RequestDate";
import { useAppActive } from "@/hooks/useAppActive";
import { useServerNow } from "@/hooks/useVoucherClock";
import { serverClockKnown } from "@/lib/serverClock";
import { quantityUnit } from "@/lib/serviceOptions";
import { Check, Pencil, Send } from "lucide-react-native";
import { useState } from "react";
import { Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { useThemeColors } from "@/hooks/useTheme";
import type { Flow } from "@/hooks/useServiceOrder";
import { pinPesos } from "@/lib/printerMap";
import { pesosToMinor } from "@/lib/quoteRequests";
import {
  agreedPayment,
  canDiscussPrice,
  dateInput,
  dateWords,
  dealExpired,
  editable,
  jobSummary,
  offerDestination,
  validDate,
  type Deal,
  type Job,
} from "@/lib/serviceOrder";
import { Action, Bar, ErrorLine } from "./Common";

export function Discussion({ deal, job, flow, name }: { deal: Deal; job: Job; flow: Flow; name: string }) {
  const [message, type] = useState("");
  const [offerId, counter] = useState("");
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState("");
  const colors = useThemeColors();
  const price = canDiscussPrice(deal, job);
  const payment = agreedPayment(deal);
  const expired = dealExpired(deal);
  const open = !expired && editable(deal);
  const value = pesosToMinor(amount);
  const offer = open && price ? deal.events.find((event) => event.kind !== "message" && event.status === "open") : null;
  const offered = offer && offer.kind !== "message" ? offer : null;
  const expressWait = !!job.service.express && !!deal.supplierId && deal.priceMode === "fixed";
  const next = flow.nextShop;
  const events = deal.events.filter((event) => event.kind === "message" || price);
  return (
    <>
      <View className="flex-row gap-2 px-4 py-2">
        {[
          [offered ? "Offered" : "Price", offered ? pinPesos(offered.totalMinor) : deal.agreedMinor && pinPesos(deal.agreedMinor)],
          [offered ? "Proposed" : "Ready", offered ? dateWords(offered.readyAt) : deal.readyAt && dateWords(deal.readyAt)],
          ["File", deal.fileChecked && "Checked"],
        ].map(([title, answer]) => (
          <View
            key={String(title)}
            className="flex-1 rounded-xl border border-outline p-2"
            style={answer && (!offered || title === "File") ? { borderColor: colors.success } : undefined}
          >
            <View className="flex-row items-center gap-1">
              {!!answer && (!offered || title === "File") && <Check size={13} color={colors.success} />}
              <Text className="text-caption text-text-muted">{title}</Text>
            </View>
            <Text className="text-body font-bold text-text-primary">{answer || "Pending"}</Text>
          </View>
        ))}
      </View>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingHorizontal: 16, gap: 10, paddingBottom: 16 }}
      >
        <Text className="text-center text-caption text-text-muted">
          Request sent · {job.service.name} · {jobSummary(job)} · {job.quantity} {quantityUnit(job.service, job.quantity)}
        </Text>
        {open && expressWait && deal.expiresAt && <AnswerClock expiresAt={deal.expiresAt} />}
        {open && !events.length && (
          <Text className="text-body text-text-secondary">
            {job.service.express && deal.supplierId
              ? "Waiting for the shop to accept."
              : "Waiting for a reply from " + name + "."}
          </Text>
        )}
        {events.map((event) => {
          if (event.kind === "message")
            return (
              <View
                key={event.id}
                style={{ maxWidth: "88%" }}
                className={
                  event.mine
                    ? "self-end rounded-card bg-action-yellow p-3"
                    : "self-start rounded-card bg-surface-variant p-3"
                }
              >
                <Text className={event.mine ? "text-body text-action-yellow-on" : "text-body text-text-primary"}>
                  {event.counterMinor && event.date
                    ? "Counter · " + pinPesos(event.counterMinor) + " · " + dateWords(event.date)
                    : event.text}
                </Text>
                <Text className={event.mine ? "text-caption text-action-yellow-on" : "text-caption text-text-muted"}>
                  {Number.isFinite(Date.parse(event.sentAt)) &&
                    new Date(event.sentAt).toLocaleTimeString("en-PH", {
                      hour: "numeric",
                      minute: "2-digit",
                      timeZone: "Asia/Manila",
                    })}
                </Text>
              </View>
            );
          const destination = deal.supplierId === null ? offerDestination(event) : null;
          const active = open && event.status === "open";
          return (
            <View key={event.id} className="mr-6 gap-2 rounded-card border border-brand bg-surface p-3">
              <Text className="text-caption font-bold text-text-primary">
                {event.kind === "schedule" ? "NEW SCHEDULE" : "PRICE OFFER"}
              </Text>
              <Text className="text-h2 font-bold text-text-primary">{pinPesos(event.totalMinor)}</Text>
              <Text className="text-body text-text-secondary">
                Ready {dateWords(event.readyAt, true)}
                {event.note && " · " + event.note}
              </Text>
              {(event.deliveryAddress || (deal.supplierId && flow.selection?.proposal?.addressId)) && (
                <Text className="text-body text-text-secondary">Delivery included</Text>
              )}
              {destination && <Text className="text-body font-bold text-text-primary">{destination}</Text>}
              {active && deal.supplierId === null && !destination && (
                <ErrorLine text="Ask GRIDGO to confirm pickup or delivery before accepting." />
              )}
              {event.status === "accepted" && <Text className="text-body font-bold text-success">Accepted ✓</Text>}
              {active && (
                <View className="flex-row gap-2">
                  <Pressable
                    accessibilityRole="button"
                    disabled={flow.busy || (deal.supplierId === null && !destination)}
                    className="gg-btn-primary flex-1"
                    onPress={() => flow.reply({ action: "accept", offerId: event.id })}
                  >
                    <Text className="text-button text-action-yellow-on">Accept</Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    className="gg-btn-secondary flex-1"
                    onPress={() => {
                      counter(offerId === event.id ? "" : event.id);
                      setAmount("");
                      setDate(dateInput(event.readyAt));
                    }}
                  >
                    <Text className="text-button text-text-primary">Counter</Text>
                  </Pressable>
                </View>
              )}
              {active && offerId === event.id && (
                <>
                  <TextInput
                    accessibilityLabel="Counter offer in pesos"
                    className="gg-field px-3"
                    placeholderTextColor={colors.textMuted}
                    placeholder="Amount in pesos"
                    keyboardType="decimal-pad"
                    value={amount}
                    onChangeText={setAmount}
                  />
                  <RequestDate label="Counter date" value={date} onChange={setDate} />
                  {!!amount && !value && <ErrorLine text="Enter a positive amount with up to two decimal places." />}
                  {!!date && !validDate(date) && <ErrorLine text="Choose today or later." />}
                  <Action
                    title="Send counter"
                    disabled={flow.busy || !value || !validDate(date)}
                    onPress={async () => {
                      if (!value || !validDate(date)) return;
                      const sent = await flow.reply({ action: "counter", offerId, totalMinor: value, date });
                      if (sent) counter("");
                    }}
                  />
                </>
              )}
            </View>
          );
        })}
        {flow.checkingAnswer ? (
          <Text className="text-body text-text-secondary">Checking the shop’s answer…</Text>
        ) : deal.status === "declined" || expired ? (
          <>
            <Text className="text-body text-text-secondary">{expired ? "This request has expired." : "This request has ended."}</Text>
            {expired && expressWait && (
              <Text className="text-body text-text-primary">Nothing was charged.</Text>
            )}
            {next ? (
              <Action title={"Try " + next.name} sub={pinPesos(next.price.totalMinor)} onPress={() => flow.open(next)} />
            ) : (
              <Action
                title={deal.supplierId ? "Find another shop" : "Return to Preview"}
                sub={job.service.name}
                onPress={() => flow.edit("preview")}
              />
            )}
          </>
        ) : (
          !open &&
          !payment && <Text className="text-body text-text-secondary">Waiting for the confirmed payment details.</Text>
        )}
        {open && deal.supplierId && (
          <Pressable accessibilityRole="button" className="gg-btn-secondary" onPress={() => flow.beginEdit()}>
            <Pencil size={18} color={colors.textPrimary} />
            <Text className="text-button text-text-primary">Change request</Text>
          </Pressable>
        )}
      </ScrollView>
      <Bar>
        <ErrorLine text={flow.error} />
        {(open || payment) && price && (
          <View className="flex-row gap-2">
            <TextInput
              value={message}
              onChangeText={type}
              editable={!flow.busy}
              className="gg-field flex-1 px-3"
              accessibilityLabel="Message"
              placeholderTextColor={colors.textMuted}
              placeholder={"Message " + name + "…"}
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Send message"
              disabled={flow.busy || !message.trim()}
              className="gg-touch items-center justify-center"
              onPress={async () => {
                const sent = await flow.reply({ action: "message", text: message.trim() });
                if (sent) type("");
              }}
            >
              <Send size={20} color={colors.ratingInk} />
            </Pressable>
          </View>
        )}
        {payment && deal.readyAt && (
          <>
            <Text className="text-body text-text-primary">
              You both agreed · {pinPesos(payment.totalMinor)} · {dateWords(deal.readyAt, true)}
            </Text>
            <Action
              title="Proceed to payment"
              onPress={() => {
                flow.showSheet(false);
                flow.go("payment");
              }}
            />
          </>
        )}
      </Bar>
    </>
  );
}

function AnswerClock({ expiresAt }: { expiresAt: string }) {
  const active = useAppActive();
  const now = useServerNow(active ? 1000 : 60000);
  const seconds = Math.ceil((Date.parse(expiresAt) - now) / 1000);
  if (!serverClockKnown() || !Number.isFinite(seconds) || seconds <= 0) return null;
  return (
    <Text className="text-center text-h1 font-bold text-text-primary">
      {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}
    </Text>
  );
}
