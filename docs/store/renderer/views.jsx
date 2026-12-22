// The two complete routes and all visible order controls come from gridgo-client.
// Recreate only the native navigation chrome and the surrounding scroll positions.
import { createRoot } from "react-dom/client";
import { ScrollView, Text, View } from "react-native";
import { ArrowLeft, ChevronLeft } from "lucide-react-native";
import { useThemeColors } from "@/hooks/useTheme";
import PrioritiesScreen from "@/app/request/rank";
import HowSoonScreen from "@/app/request/how-soon";
import { ChatTitle } from "@/components/ChatTitle";
import { GridgoLogo } from "@/components/GridgoLogo";
import { GridgoTabBar } from "@/components/GridgoTabBar";
import { HeaderNotificationBell } from "@/components/HeaderNotificationBell";
import { HomeCategoryCircles } from "@/components/HomeCategoryCircles";
import { HomeExpressTile } from "@/components/HomeExpressTile";
import { HomeFeaturedPrints } from "@/components/HomeFeaturedPrints";
import { HomeSearch } from "@/components/HomeSearch";
import { HomeSmartTile } from "@/components/HomeSmartTile";
import { OrderDisclosure } from "@/components/OrderDisclosure";
import { OrderTrackerView } from "@/components/OrderTrackerView";
import { PrimaryButton } from "@/components/PrimaryButton";
import { ProductPreview } from "@/components/ProductPreview";
import { PushedHeaderActions } from "@/components/PushedHeaderActions";
import { Screen } from "@/components/Screen";
import { ScreenHeader } from "@/components/ScreenHeader";
import { ShopChatConversation } from "@/components/ShopChatConversation";
import { StepTrailBar } from "@/components/StepTrail";
import { TabScreen } from "@/components/TabScreen";
import { TABS, isBarTab } from "@/constants/tabs";
import blueprint from "./samples/blueprint_cad_plotting.jpg";
import flyers from "./samples/flyers.jpg";
import apparel from "./samples/custom_apparel.jpg";

const { scene, platform, top } = window.storeDevice;
const ios = platform === "ios";
const noop = () => {};
const orderId = "ord_f2c5908b31d4";
const categories = [
  ["marketing_collateral", "Marketing & Promotional Collateral"],
  ["corporate_event_merch", "Corporate & Event Merchandise"],
  ["recognition_awards_signage", "Recognition, Awards & Signage"],
  ["specialized_prototyping", "Specialized & Prototyping Services"],
  ["document_publication", "Documents & Publications"],
].map(([code, name]) => ({ code, name, subcategories: [] }));

// Public sample products and client-facing amounts in centavos from local seed data.
const samples = [
  ["CAD plotting", blueprint, 9425, "per_unit"],
  ["Flyers", flyers, 58000, "per_package", 100],
  ["Custom apparel", apparel, 7250, "per_unit"],
].map(([name, downloadUrl, clientFromPriceMinor, pricingUnit, packageQty], index) => ({
  name, clientFromPriceMinor, pricingUnit, packageQty, id: String(index),
  photos: [{ fileId: String(index), downloadUrl }],
}));

function Home() {
  const routes = TABS.filter((tab) => isBarTab(tab.name)).map(({ name }) => ({ key: name, name }));
  return <>
    <TabScreen>
      <ScrollView contentContainerClassName="gg-page grow gap-3 pb-3 pt-2">
        <ScreenHeader><GridgoLogo /></ScreenHeader>
        <HomeSearch placeholder="What are we printing?" categories={categories} onPick={noop} onOpenPicker={noop} />
        <HomeFeaturedPrints samples={samples} onPick={noop} onSeeAll={noop} loading={false} />
        <View className="gap-2" testID="store-categories">
          <Text className="text-h3 text-text-primary">Shop by category</Text>
          <HomeCategoryCircles categories={categories} onPress={noop} expressBadge />
        </View>
        <View className="flex-row items-stretch gap-3">
          <View className="min-w-0 flex-1">
            <HomeSmartTile view={{ kind: "orders", label: "Your orders" }} onPress={noop} />
          </View>
          <View className="min-w-0 flex-1"><HomeExpressTile onPress={noop} /></View>
        </View>
      </ScrollView>
    </TabScreen>
    <GridgoTabBar state={{ routes, index: 0 }} />
  </>;
}

// The attached-file section at the ProductPreview scroll position.
function Artwork() {
  return <Screen edges={["bottom"]}>
    <StepTrailBar current="artwork" onStep={noop} />
    <ScrollView contentContainerClassName="gg-page gap-4 py-4">
      <View testID="store-preview">
        <ProductPreview subcategoryCode="flyers" artworkFileId="sample" artworkName="Market day.png"
          productName="Flyers" size="A5" printSize={{ width: 148000, height: 210000 }} />
      </View>
      <OrderDisclosure title="Exact colours" summary="Optional · match brand or school colours" icon="swatches" open={false} onToggle={noop} />
    </ScrollView>
    <View className="gg-page py-2"><PrimaryButton label="Go to checkout" onPress={noop} /></View>
  </Screen>;
}

const at = (time) => "2026-08-14T" + time + ":00+08:00";
const tracker = {
  status: "printing", readyBy: at("09:50"), quickMessages: [], pickup: null,
  steps: [
    { key: "sent", status: "done", at: at("08:55") },
    { key: "accepted", status: "done", at: at("09:12") },
    { key: "printing", status: "current", at: at("09:25"), progress: { done: 64, total: 100, unit: "pieces" } },
    { key: "ready", status: "upcoming", expectedAt: at("09:50") },
    { key: "delivered", status: "upcoming" },
  ],
};
function Tracking() {
  return <Screen edges={["bottom"]}>
    <OrderTrackerView orderId={orderId} tracker={tracker} productLine="Flyers · A5 · Matte · 100 pieces"
      delivery shop={null} pin={false} now={Date.parse(at("09:41"))} />
  </Screen>;
}

function Navigation({ title, chat }) {
  const colors = useThemeColors();
  const Back = ios ? ChevronLeft : ArrowLeft;
  return <View style={{ paddingTop: top }}>
    <View className="flex-row items-center" style={{ height: ios ? 48 : 64 }}>
      <View className="w-12 items-center"><Back size={ios ? 26 : 22} color={colors.textPrimary} /></View>
      <View style={{ flex: 1, alignItems: ios ? "center" : "flex-start", paddingLeft: ios ? 0 : 8 }}>
        {chat ? <ChatTitle icon="start" name="Print shop" status="Through GRIDGO" /> :
          <Text className="text-h3 text-text-primary">{title}</Text>}
      </View>
      {chat ? (ios && <View className="w-12" />) : ios ? <HeaderNotificationBell /> : <PushedHeaderActions />}
    </View>
  </View>;
}

const screens = {
  logo: { title: "", screen: <GridgoLogo size={96} /> },
  home: { title: "", screen: <Home /> },
  timing: { title: "New request", screen: <HowSoonScreen /> },
  priorities: { title: "Your priorities", screen: <PrioritiesScreen /> },
  artwork: { title: "Artwork", screen: <Artwork /> },
  tracking: { title: "Track order", screen: <Tracking /> },
  chat: { title: "Print shop", screen: <ShopChatConversation orderId={orderId} onOpenOrder={noop} /> },
};
const { title, screen } = screens[scene];
createRoot(document.getElementById("root")).render(
  <View className="flex-1 bg-canvas">
    {title ? <Navigation title={title} chat={scene === "chat"} /> : null}
    {screen}
  </View>,
);
