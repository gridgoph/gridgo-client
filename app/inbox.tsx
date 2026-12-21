import { RefreshControl, ScrollView, View } from "react-native";

import { NotificationInbox } from "@/components/NotificationInbox";
import { Screen } from "@/components/Screen";
import { usePullToRefresh } from "@/hooks/usePullToRefresh";
import { useListScrolled } from "@/hooks/useRowsInSteps";
import { refreshInboxOnPull } from "@/store/notifications";

/**
 * The inbox, pushed over whatever screen the header bell was tapped on (#230).
 *
 * The same body as the Notifications tab. It is its own route so back
 * returns the client to the order or basket they were in, which jumping to
 * the tab would have closed.
 */
export default function InboxScreen() {
  // The inbox draws its top first and the rest once this is scrolled.
  const list = useListScrolled();
  const pull = usePullToRefresh(refreshInboxOnPull);
  return (
    /* Bottom only — the stack header above has already cleared the status bar. */
    <Screen edges={["bottom"]}>
      <ScrollView
        overScrollMode="never"
        className="gg-screen"
        onScroll={list.onScroll}
        scrollEventThrottle={16}
        refreshControl={<RefreshControl {...pull} />}
      >
        <View className="gg-page gap-3 pb-12 pt-1">
          <NotificationInbox scrolled={list.scrolled} />
        </View>
      </ScrollView>
    </Screen>
  );
}
