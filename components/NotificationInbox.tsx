import { usePendingRequests } from "@/hooks/usePendingRequests";
import { requestAlertPath } from "@/lib/serviceRequests";
import { agreedRequestsOn } from "@/lib/oneOrder";
import { usePlatformSettings } from "@/store/platformSettings";
import { useLiveRefresh } from "@/hooks/useLiveRefresh";
import { useRowsInSteps } from "@/hooks/useRowsInSteps";
import { useCallback } from "react";
import { Linking, Text, View } from "react-native";
import { Pressable } from "@/components/Pressable";
import { useFocusEffect, useRouter, type Href } from "expo-router";

import { AppUpdateNotices } from "@/components/AppUpdateNotices";
import { EmptyState } from "@/components/EmptyState";
import { ErrorState } from "@/components/ErrorState";
import { NotificationCard } from "@/components/NotificationCard";
import { TabSticker } from "@/components/TabSticker";
import { PushEnableCard } from "@/components/PushEnableCard";
import { SkeletonList } from "@/components/Skeleton";
import { businessApplicationSentBack } from "@/lib/accountProfile";
import { MEMBERS_ROUTE, opensMembers, partnershipRoute } from "@/lib/organizationMembers";
import { isSurveyNotification, surveyRoute } from "@/lib/survey";
import { MY_ORGS_ROUTE, opensMyOrgs } from "@/lib/memberships";
import { opensVoucherWallet, VOUCHERS_ROUTE } from "@/lib/vouchers";
import { chatNotificationRoute, groupNotificationRoute } from "@/lib/push";
import { quoteNotificationRoute } from "@/lib/quoteRequests";
import { appInstallChannel } from "@/lib/buildDistribution";
import { openReleaseDestination, releaseNoticeDestination } from "@/lib/releasePush";
import { RECEIPT_FROM_NOTICE } from "@/lib/receipt";
import { openTab } from "@/lib/tabReturn";
import { ACK_RECEIPT_NOTIFICATION_TYPE } from "@/lib/acknowledgementReceipt";
import { userFacingError } from "@/lib/copy";
import { PLAY_OPTIN_PUSH_TYPE, PLAY_OPTIN_ROUTE } from "@/lib/playOptin";
import {
  APPLICATION_ROUTE,
  isApplicationNotification,
  isOrganizationNotification,
  ORGANIZATIONS_ROUTE,
} from "@/lib/organization";
import {
  isGroupUnread,
  openApplicationNoticeId,
  partitionInbox,
  type NotificationGroup,
} from "@/lib/notificationPresentation";
import {
  isNotificationRead,
  useNotifications,
} from "@/store/notifications";
import { useSession } from "@/store/session";

/**
 * Every update on the client's jobs: the inbox body, drawn by the
 * Notifications tab and by the inbox a pushed screen's bell opens (#230).
 *
 * The list paints from cache on the first frame. A background refresh then
 * replaces it. Stage rails come from `orderTitle` / `orderState` /
 * `fulfillmentMode` on the notification itself — this screen does not wait
 * on `GET /orders`.
 *
 * One card per job (`groupInbox`): the API keeps a row per order step, and a
 * card per row buried the inbox under one job's history. Unread, the count
 * and the lane all follow the job's newest row; opening or swiping a card
 * marks every row in it read.
 */
export function NotificationInbox({ scrolled = true }: { scrolled?: boolean }) {
  const router = useRouter();
  const one = usePlatformSettings(s => s.settings?.oneOrderFlow?.enabled === true);
  const servicesOn = usePlatformSettings((s) => agreedRequestsOn(s.settings));
  const { items, loading, error, refresh, readIds, markManyRead, markAllRead, snapshot, readFailedIds } =
    useNotifications();

  useLiveRefresh(["notifications"], refresh, { refreshOnFocus: false });

  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh]),
  );

  const applicationSentBack = useSession((state) => businessApplicationSentBack(state.user));
  const accountType = useSession((state) => state.user?.accountType);
  const applicationNoticeId = openApplicationNoticeId(items, applicationSentBack);
  const requests = usePendingRequests();
  const waitingRequests = new Set(requests.filter((row) => row.actionBy === "client").map((row) => row.id));
  const { needYou, updates } = partitionInbox(items, { applicationNoticeId, waitingRequests });
  const unread = [...needYou, ...updates].filter((group) =>
    isGroupUnread(group, (item) => isNotificationRead(item, readIds)),
  );
  const unreadCount = unread.length;
  const single = unreadCount === 1 ? unread[0] : null;
  const markLabel = single ? "Mark as read" : "Mark all as read";
  const splitInbox = needYou.length > 0 && updates.length > 0;
  // A long inbox is drawn top first (`useRowsInSteps`); the two lanes are one
  // list, cut where the drawing has reached. A parent that does not say
  // whether its scroll view has moved gets every card, in steps.
  const rows = useRowsInSteps(needYou.length + updates.length, "inbox", scrolled);
  const needYouDrawn = needYou.slice(0, rows.count);
  const updatesDrawn = updates.slice(0, Math.max(0, rows.count - needYou.length));

  function renderRow(group: NotificationGroup) {
    const notification = group.latest;
    const markGroupRead = () => void markManyRead(group.items.map((item) => item.id));
    // A message opens its conversation, as its push does (#231).
    const chatRoute = chatNotificationRoute(notification);
    // A quote notice opens its quote (gridgo-api#226).
    const requestRoute = (notification.oneOrderFlow ? one : servicesOn) && requestAlertPath(notification);
    const quoteRoute = quoteNotificationRoute(notification);
    const partnership = partnershipRoute(notification.type);
    // A group update opens the group, which carries the shared tracking.
    const groupRoute = groupNotificationRoute(notification);
    // A release notice opens this install's own store, exactly as its push does.
    const release = releaseNoticeDestination(notification, notification.title, appInstallChannel());
    return (
      <NotificationCard
        key={group.key}
        group={group}
        applicationNoticeId={applicationNoticeId}
        read={!isGroupUnread(group, (item) => isNotificationRead(item, readIds))}
        onOpen={
          release
            ? () => {
                markGroupRead();
                void openReleaseDestination(release, (url) => Linking.openURL(url));
              }
            : isOrganizationNotification(notification.type)
            ? () => {
                // The officer check is answered on the Organizations tab (#165).
                markGroupRead();
                openTab(router, ORGANIZATIONS_ROUTE);
              }
            : opensMyOrgs(notification)
            ? () => {
                // A membership notice is about the org, not a job (#475).
                markGroupRead();
                router.push(MY_ORGS_ROUTE);
              }
            : opensVoucherWallet(notification.type)
            ? () => {
                // A voucher notice is about the wallet, not a job.
                markGroupRead();
                router.push(VOUCHERS_ROUTE);
              }
            : opensMembers(notification.type, accountType)
            ? () => {
                // Somebody asked, confirmed or left (#474).
                markGroupRead();
                router.push(MEMBERS_ROUTE);
              }
            : partnership
            ? () => {
                markGroupRead();
                router.push(partnership);
              }
            : isApplicationNotification(notification.type)
            ? () => {
                // Sent back: the application opens with what was sent filled in.
                markGroupRead();
                router.push(APPLICATION_ROUTE);
              }
            : notification.type === PLAY_OPTIN_PUSH_TYPE
            ? () => {
                // The Play tester broadcast opens its steps, as its push does.
                markGroupRead();
                router.push(PLAY_OPTIN_ROUTE);
              }
            : requestRoute
            ? () => {
                markGroupRead();
                router.push(requestRoute);
              }
            : groupRoute
            ? () => {
                markGroupRead();
                // A route this app declares, built at runtime.
                router.push(groupRoute as Href);
              }
            : quoteRoute
            ? () => {
                markGroupRead();
                // A route this app declares, built at runtime.
                router.push(quoteRoute as Href);
              }
            : chatRoute
            ? () => {
                markGroupRead();
                // A route this app declares, built at runtime.
                router.push(chatRoute as Href);
              }
            : notification.orderId
            ? () => {
                markGroupRead();
                if (isSurveyNotification(notification.type)) {
                  router.push(surveyRoute(notification.orderId as string) as Href);
                  return;
                }
                if (notification.type === "order_receipt_ready") {
                  // Opening the notice is the receipt being issued: it prints (#229).
                  router.push({
                    pathname: "/order/receipt",
                    params: { orderId: notification.orderId, from: RECEIPT_FROM_NOTICE },
                  });
                  return;
                }
                if (notification.type === ACK_RECEIPT_NOTIFICATION_TYPE) {
                  router.push({
                    pathname: "/order/acknowledgement-receipt",
                    params: { orderId: notification.orderId },
                  });
                  return;
                }
                router.push(`/order/${notification.orderId}`);
              }
            : null
        }
        onMarkRead={markGroupRead}
      />
    );
  }

  return (
    <>
      {/*
        App updates, pinned above the jobs. Local to this phone: they are not
        in the unread line or the list below, which both belong to jobs.
      */}
      <AppUpdateNotices />
      {/*
        How many cards are new, and the way to clear them, on one line. It
        was a blue clock pill up here and a full-width button at the foot
        of the list: a clock says "waiting", which unread is not, and the
        button sat below every card it would clear. The dot matches the
        unread cards, so the count and the cards read as one fact.
      */}
      {unreadCount > 0 ? (
        <View className="min-h-11 flex-row flex-wrap items-center justify-between gap-x-2">
          <View className="flex-row items-center gap-2">
            <View className="h-2 w-2 rounded-pill bg-action-yellow" aria-hidden />
            <Text className="text-body font-medium text-text-secondary">{`${unreadCount} unread`}</Text>
          </View>
          {single || snapshot ? (
            <Pressable
              onPress={() => single ? void markManyRead(single.items.map((item) => item.id)) : void markAllRead()}
              accessibilityRole="button"
              accessibilityLabel={markLabel}
              className="gg-touch justify-center"
              style={({ pressed }) => (pressed ? { opacity: 0.6 } : undefined)}
            >
              <Text className="text-body font-bold text-text-primary">{markLabel}</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      {/*
        The screen about being told things is where asking to be told them
        needs no explaining, and it is reachable at any time — so a client
        who dismissed the ask elsewhere, or refused it months ago, always
        has a way back. It draws nothing once permission is granted.
      */}
      {unread.some(({ latest }) => readFailedIds.includes(latest.id)) && !error ? (
        <Text accessibilityRole="alert" accessibilityLiveRegion="polite" className="text-body text-error">
          Couldn’t mark as read. Try again.
        </Text>
      ) : null}
      <PushEnableCard />

      {error ? (
        <ErrorState
          label="Could not load"
          body={userFacingError(
            new Error(error),
            "Could not load your updates. Check your connection and try again.",
          )}
          onRetry={() => void refresh()}
        />
      ) : null}

      {loading && !items.length ? (
        <>
          <Text className="text-body text-text-muted">Loading your updates…</Text>
          <SkeletonList count={3} />
        </>
      ) : null}

      {needYou.length ? (
        <View className="gap-3">
          <SectionHead label="Needs you" count={needYou.length} />
          {needYouDrawn.map(renderRow)}
        </View>
      ) : null}

      {updatesDrawn.length ? (
        <View className="gap-3">
          {splitInbox ? <SectionHead label="Updates" /> : null}
          {updatesDrawn.map(renderRow)}
        </View>
      ) : null}

      {!items.length && !loading && !error ? (
        <EmptyState
          illustration={<TabSticker name="notifications" size={42} focused />}
          title="You are all caught up"
          body="You’ll see order updates, pickup reminders and messages here."
        />
      ) : null}
    </>
  );
}

function SectionHead({ label, count }: { label: string; count?: number }) {
  return (
    <View className="flex-row items-center gap-2">
      <Text className="text-h3 text-text-primary" accessibilityRole="header">{label}</Text>
      {count != null && count > 0 ? (
        <View className="rounded-pill bg-action-yellow px-2 py-0.5">
          <Text className="text-caption font-bold text-action-yellow-on">{count}</Text>
        </View>
      ) : null}
    </View>
  );
}
