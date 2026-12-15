import { DateCalendar } from "./RequestDate";
import { quantityUnit } from "@/lib/serviceOptions";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { CalendarDays, FileText, ScrollText, Star, Store, X, type LucideIcon } from "lucide-react-native";
import { useEffect, useState } from "react";
import { Pressable, ScrollView, Text, View, useWindowDimensions } from "react-native";
import { useKeyboardState } from "react-native-keyboard-controller";

import { PrinterMap } from "@/components/express/PrinterMap";
import { ShopProfilePanel, ShopSheetPreview } from "@/components/express/ShopProfile";
import { Screen } from "@/components/Screen";
import { Sheet } from "@/components/Sheet";
import type { Flow } from "@/hooks/useServiceOrder";
import { useThemeColors } from "@/hooks/useTheme";
import { listAddresses, type ClientAddress } from "@/lib/api";
import { distanceLabel } from "@/lib/express";
import { pinPesos } from "@/lib/printerMap";
import {
  activeDeal,
  canSend,
  shopAvailable,
  dateInput,
  dateWords,
  jobSummary,
  pickupLabel,
  validDate,
  type Job,
  type Shop,
} from "@/lib/serviceOrder";
import { shopProfileOn, type ProfileTab } from "@/lib/shopProfileRead";
import { useShopProfiles } from "@/store/shopProfiles";
import { Action, artworkNames, Bar, ErrorLine, Mark } from "./Common";
import { Discussion } from "./Discussion";

export function ShopMap({ flow, job }: { flow: Flow; job: Job }) {
  const { shops, selection, deal } = flow;
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const [pad, setPad] = useState(200);
  const height = useWindowDimensions().height;
  const first = selection?.shop.supplierId ?? shops?.[0]?.supplierId ?? null;
  const admin = deal?.supplierId === null;
  return (
    <Screen edges={["bottom"]}>
      {!admin && shops && (
        <>
          <PrinterMap
            cards={shops}
            place={flow.place}
            selectedId={first}
            minimumMinor={null}
            padBottom={pad}
            recenterKey={0}
            onPrinter={(id) => {
              const shop = shops.find((s) => s.supplierId === id);
              if (shop) flow.open(shop);
            }}
          />
          <View className="absolute left-3 right-3 top-3 flex-row items-center gap-2 rounded-card border border-outline bg-surface pl-3">
            <Text className="flex-1 text-caption text-text-secondary" numberOfLines={2}>
              {[job.service.name, jobSummary(job), job.quantity + " " + quantityUnit(job.service, job.quantity), artworkNames(job, true)].filter(Boolean).join(" · ")}
            </Text>
            {deal?.status !== "agreed" && (
              <Pressable
                accessibilityRole="button"
                className="gg-touch justify-center pr-3"
                onPress={() => flow.edit("preview")}
              >
                <Text className="text-body font-bold text-text-primary">Edit</Text>
              </Pressable>
            )}
          </View>
          <View
            className="absolute bottom-0 left-0 right-0 gap-2 rounded-t-card border-t border-outline bg-surface px-4 pb-5 pt-2"
            onLayout={(event) => setPad(event.nativeEvent.layout.height)}
            style={{ maxHeight: height * 0.4, paddingBottom: Math.max(16, insets.bottom) }}
          >
            <View className="h-1 w-10 self-center rounded-pill bg-outline" />
            <View className="flex-row items-center justify-between">
              <Text className="flex-1 text-body-lg font-bold text-text-primary">
                {shops.length} {shops.length === 1 ? "shop" : "shops"} can print this
              </Text>
              <Text className="text-caption text-text-muted">Nearest first</Text>
            </View>
            {!flow.sheet && <ErrorLine text={flow.error} />}
            <ScrollView contentContainerStyle={{ gap: 8, paddingBottom: 12 }}>
              {shops.map((shop) => (
                <Pressable
                  key={shop.supplierId}
                  accessibilityRole="button"
                  onPress={() => flow.open(shop)}
                  className="flex-row items-center gap-3 rounded-card border border-outline bg-surface p-3"
                  style={shop.supplierId === first && { borderColor: colors.ratingInk }}
                >
                  <Mark icon={Store} />
                  <View className="min-w-0 flex-1">
                    <Text className="text-body font-bold text-text-primary">{shop.name}</Text>
                    <Text className="text-caption text-text-muted">
                      {distanceLabel(shop.distanceMeters)} ·{" "}
                      {shopAvailable(shop) ? "Ready " + dateWords(shop.readyAt) : "Closed"}
                    </Text>
                  </View>
                  <View className="items-end">
                    <Text className="text-body font-bold text-text-primary">{pinPesos(shop.price.totalMinor)}</Text>
                    <Text className="text-caption text-text-muted">est.</Text>
                  </View>
                </Pressable>
              ))}
            </ScrollView>
          </View>
        </>
      )}
      {admin && !activeDeal(deal) && (
        <Bar>
          <Text className="text-h2 text-text-primary">This request has ended.</Text>
          <Action title="Return to Preview" sub={job.service.name} onPress={() => flow.edit("preview")} />
        </Bar>
      )}
      {admin && activeDeal(deal) && (
        <Bar>
          <Text className="text-h2 text-text-primary">Request sent to GRIDGO</Text>
          <Text className="text-body text-text-secondary">We’ll send your quote here.</Text>
          <Action title="View request" sub="GRIDGO" onPress={() => flow.showSheet(true)} />
        </Bar>
      )}
      <Sheet open={flow.sheet} title="Request" header="grabber" maxHeightRatio={0.94} onClose={flow.closeSheet}>
        <ShopContent flow={flow} job={job} shop={selection?.shop ?? null} />
      </Sheet>
    </Screen>
  );
}

function ShopContent({ flow, job, shop }: { flow: Flow; job: Job; shop: Shop | null }) {
  const c = useThemeColors();
  const height = useWindowDimensions().height;
  const insets = useSafeAreaInsets();
  const keyboard = useKeyboardState((state) => (state.isVisible ? state.height : 0));
  // Sheet owns keyboard padding. Bound the scrollable body to the remaining
  // space, including the grabber and the sheet's bottom safe area.
  const space = height - keyboard - insets.top - Math.max(insets.bottom, 12) - 16;
  const [tab, setTab] = useState<ProfileTab | null>(null);
  const profile = shopProfileOn(flow.settings) && shop ? shop.supplierId : null;
  const entry = useShopProfiles((s) => (profile ? (s.entries[profile] ?? null) : null));
  useEffect(() => {
    if (profile) void useShopProfiles.getState().load(profile);
  }, [profile]);
  const name = shop?.name ?? "GRIDGO";
  const talking = flow.deal && !flow.editing;
  if (shop && profile && tab)
    return (
      <ShopProfilePanel
        card={shop}
        entry={entry}
        tab={tab}
        onTab={setTab}
        height={height * 0.83}
        onClose={() => setTab(null)}
        onRetry={() => useShopProfiles.getState().load(profile, { retry: true })}
        action={<Action title="Back to request" sub={job.service.name} onPress={() => setTab(null)} />}
      />
    );
  return (
    <View
      testID="request-panel"
      style={{ flexShrink: 1, maxHeight: Math.max(0, Math.min(space, height * (talking ? 0.86 : 0.8))) }}
    >
      <View className="flex-row items-center gap-3 px-4 py-2">
        <Mark icon={Store} />
        <Pressable
          className="flex-1"
          accessibilityRole="button"
          disabled={!profile || entry?.status === "missing"}
          onPress={() => setTab("services")}
        >
          <Text className="text-h3 font-bold text-text-primary">{name}</Text>
          {shop && (
            <View className="flex-row items-center gap-1">
              {shop.rating && shop.rating.count >= 5 && (
                <>
                  <Star color={c.ratingInk} size={14} />
                  <Text className="text-caption text-text-muted">
                    {shop.rating.average} · {shop.rating.count} reviews ·
                  </Text>
                </>
              )}
              <Text className="text-caption text-text-muted">{distanceLabel(shop.distanceMeters)}</Text>
            </View>
          )}
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Close sheet"
          onPress={flow.closeSheet}
          className="gg-touch items-center justify-center rounded-pill bg-surface-variant"
        >
          <X size={20} color={c.textPrimary} />
        </Pressable>
      </View>
      {talking && flow.deal ? (
        <Discussion flow={flow} deal={flow.deal} job={job} name={name} />
      ) : (
        shop &&
        flow.selection && (
          <ProposalForm flow={flow} job={job} selection={flow.selection}>
            {profile && <ShopSheetPreview entry={entry} onOpen={setTab} />}
          </ProposalForm>
        )
      )}
    </View>
  );
}

function Change({
  icon: Icon,
  label,
  value,
  onPress,
}: {
  icon: LucideIcon;
  label: string;
  value: string;
  onPress: () => void;
}) {
  const colors = useThemeColors();
  return (
    <View className="flex-row items-center gap-3 border-b border-outline-subtle py-2">
      <Icon size={18} color={colors.ratingInk} />
      <View className="flex-1">
        <Text className="text-caption text-text-muted">{label}</Text>
        <Text className="text-body font-bold text-text-primary">{value}</Text>
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={"Change " + label}
        onPress={onPress}
        className="min-h-11 justify-center"
      >
        <Text className="rounded-pill border border-outline px-3 py-2 text-caption text-text-primary">Change</Text>
      </Pressable>
    </View>
  );
}

function ProposalForm({
  flow,
  job,
  selection,
  children,
}: {
  flow: Flow;
  job: Job;
  selection: NonNullable<Flow["selection"]>;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const { shop, proposal } = selection;
  const { setError } = flow;
  const [date, showDate] = useState(false);
  const [place, showPlace] = useState(false);
  const [addresses, setAddresses] = useState<ClientAddress[]>([]);
  useEffect(() => {
    if (!shop.deliveryAvailable) return;
    let active = true;
    void listAddresses()
      .then((rows) => {
        if (active) setAddresses(rows);
      })
      .catch(() => {
        if (active) setError("Couldn’t load saved places. Reopen this shop to retry.");
      });
    return () => {
      active = false;
    };
  }, [shop, setError]);
  const address = addresses.find((a) => a.id === proposal.addressId);
  function choose(addressId: string | null) {
    flow.select({ shop, proposal: { ...proposal, addressId } });
    showPlace(false);
  }
  const earliest = dateInput(shop.readyAt);
  const soonest = earliest === proposal.date;
  return (
    <>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, gap: 12 }}>
        {children}
        <View className="rounded-card border border-outline bg-surface px-3">
          <Change icon={FileText} label="File" value={artworkNames(job)} onPress={() => flow.edit("files")} />
          <Change
            icon={ScrollText}
            label="Specs"
            value={jobSummary(job) + " · " + job.quantity + " " + quantityUnit(job.service, job.quantity)}
            onPress={() => flow.edit("preview")}
          />
          <Change
            icon={CalendarDays}
            label="Date you need it"
            value={dateWords(proposal.date) + (soonest ? " · soonest this shop can do" : "")}
            onPress={() => showDate(!date)}
          />
          {date && (
            <DateCalendar
              minDate={earliest}
              value={proposal.date}
              close={() => showDate(false)}
              onChange={(value) => flow.select({ shop, proposal: { ...proposal, date: value } })}
            />
          )}
          {(!validDate(proposal.date) || proposal.date < earliest) && (
            <ErrorLine text={"Choose " + dateWords(shop.readyAt) + " or later."} />
          )}
          <Change
            icon={Store}
            label="Get it"
            value={
              address?.addressLine ??
              (shop.pickup && !proposal.addressId ? pickupLabel(shop.pickup) : "Choose delivery address")
            }
            onPress={() => showPlace(!place)}
          />
          {place && (
            <>
              {shop.pickup && (
                <Pressable accessibilityRole="button" className="gg-btn-secondary" onPress={() => choose(null)}>
                  <Text className="text-button text-text-primary">{pickupLabel(shop.pickup)}</Text>
                </Pressable>
              )}
              {shop.deliveryAvailable && (
                <>
                  {addresses.map((a) => (
                    <Pressable
                      key={a.id}
                      accessibilityRole="button"
                      className="min-h-12 justify-center"
                      onPress={() => choose(a.id)}
                    >
                      <Text className="text-body text-text-primary">Deliver to {a.addressLine}</Text>
                    </Pressable>
                  ))}
                  <Pressable
                    accessibilityRole="button"
                    className="min-h-12 justify-center"
                    onPress={() => {
                      flow.showSheet(false);
                      router.push("/saved-places");
                    }}
                  >
                    <Text className="text-body font-bold text-text-primary">Manage saved places</Text>
                  </Pressable>
                </>
              )}
            </>
          )}
        </View>
      </ScrollView>
      <Bar>
        <ErrorLine text={flow.error} />
        {!shopAvailable(shop) && <ErrorLine text="This shop is closed. Choose another shop or try again later." />}
        <View className="flex-row flex-wrap justify-between gap-1">
          <Text className="text-caption text-text-muted">{job.service.express ? "Listed price" : "Estimated price"}</Text>
          <Text className="text-caption text-text-primary">
            <Text className="font-bold">{pinPesos(shop.price.totalMinor)}</Text>
            {!job.service.express && " · agree the final price in chat"}
          </Text>
        </View>
        <Action
          title={flow.deal ? "Send new request" : "Send request"}
          disabled={flow.busy || !canSend(shop, proposal) || (!!proposal.addressId && !address)}
          onPress={() => flow.submit({ target: "shop", supplierId: shop.supplierId, ...proposal })}
        />
      </Bar>
    </>
  );
}
