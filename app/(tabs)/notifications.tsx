import { RefreshControl, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { TabScreen } from "@/components/TabScreen";
import { tabScreenContentPadding } from "@/components/GridgoTabBar";
import { NotificationInbox } from "@/components/NotificationInbox";
import { ScreenHeader } from "@/components/ScreenHeader";
import { usePullToRefresh } from "@/hooks/usePullToRefresh";
import { useListScrolled } from "@/hooks/useRowsInSteps";
import { refreshInboxOnPull } from "@/store/notifications";

/** The Alerts tab: the inbox under the tab header. */
export default function NotificationsScreen() {
  const tabPad = tabScreenContentPadding(useSafeAreaInsets().bottom);
  // The inbox draws its top first and the rest once this is scrolled.
  const list = useListScrolled();
  const pull = usePullToRefresh(refreshInboxOnPull);

  return (
    <TabScreen>
      <ScrollView
        overScrollMode="never"
        className="gg-screen"
        onScroll={list.onScroll}
        scrollEventThrottle={16}
        refreshControl={<RefreshControl {...pull} />}
        testID="inbox-scroll"
      >
        <View className="gg-page gap-3 pt-2" style={{ paddingBottom: tabPad }}>
          <ScreenHeader title="Alerts" />
          <NotificationInbox scrolled={list.scrolled} />
        </View>
      </ScrollView>
    </TabScreen>
  );
}
