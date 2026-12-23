// This module is an esbuild alias for the offline compositor only. No sessions,
// service requests, timers for live updates, push subscriptions or device I/O.
import { createContext, useEffect, useState } from "react";
import { View } from "react-native";
import { colors } from "@/constants/theme";
import { SHOP_CHAT_REMINDER } from "@/lib/shopChat";
import poster from "./samples/market.svg";

const device = window.storeDevice;
export const useSafeAreaInsets = () => ({ top: device.top, bottom: device.bottom, left: 0, right: 0 });
export const useThemeName = () => device.theme;
export const useThemeColors = () => colors[device.theme];
export const useFontScale = () => 1;
export const useReducedMotion = () => true;
export const useSharedValue = (value) => useState(() => ({ value, get() { return this.value; }, set(next) { this.value = next; } }))[0];
export const useAnimatedStyle = (getStyle) => getStyle();
export const withTiming = (value) => value;
export const withSequence = (...args) => args.at(-1);
export const withRepeat = withTiming;
export const cancelAnimation = () => {};
export const Easing = {};
export const FadeInDown = {};
export default { View };
export const HeaderHeightContext = createContext(0);
export const useRouter = () => ({});
export const useLocalSearchParams = () => ({});
export const useFocusEffect = (effect) => useEffect(effect, [effect]);
export const Stack = { Screen: () => null };
export const KeyboardAvoidingView = View;
export const GestureDetector = ({ children }) => children;
const pan = new Proxy({}, { get: () => () => pan });
export const Gesture = { Pan: () => pan };

export function Image({ source, style, contentFit, onLoad, onError, accessibilityLabel }) {
  return <img src={source.uri} alt={accessibilityLabel || ""}
    style={{ ...style, width: "100%", height: "100%", objectFit: contentFit }}
    onError={onError} onLoad={({ currentTarget: img }) =>
      onLoad?.({ source: { width: img.naturalWidth, height: img.naturalHeight } })} />;
}

// Navigation targets, closed sheets and non-visible branches.
export const AppearanceSheet = () => null;
export const QuickActionsSheet = () => null;
export const Sheet = () => null;
export const CarryOver = () => null;
export const ServiceResults = () => null;
export const ChatPhoto = () => null;
export const serviceHref = () => {};
export const openBrowserAsync = () => { throw Error("Offline only"); };
export const beginPrintJob = () => {};
export const whenHref = () => {};
export const prefetchMatch = () => {};
export const needsDropoffFirst = () => false;
export const OrderFlowErrorBoundary = () => null;
export const oneOrderOn = () => false;
export const useAppActive = () => true;
export const useLiveRefresh = () => {};
export const useChatDraft = () => ({ draft: "", pending: [], sending: false });

function state(data) {
  return Object.assign((read) => read(data), { getState: () => data });
}
export const useSession = state({ user: { id: "illustration" } });
export const useLegalConsent = state({});
export const legalGateFor = () => "clear";
export const usePlatformSettings = state({ settings: {} });
export const useServiceFeeRateBps = () => 0;
export const useCart = state({});
export const cartLineCount = () => 0;
export const useUnreadCount = () => 0;
export const useQuickActions = state({ open: false });
export const useHowSoon = state({});
export const useExpress = state({});
export const useReorderJob = state({ job: null });
export const useNotificationNudge = state({ seq: 0 });
export const useNotifications = state({ items: [], readIds: [] });
export const useShopChatReports = state({ reportedIds: [] });
export const usePriorities = state({ saving: false, clearSaveError: () => {} });
export const useJobDeadline = state({});
export const useOrderRanking = state({ ranking: ["speed", "quality", "cost", "distance"] });
export const withJobRanking = (job) => job;
export const withJobFulfilment = (job) => job;

export const useArtworkImage = () => ({
  file: { originalFilename: "Market day.png", detected: { pixelWidth: 1480, pixelHeight: 2100 } },
  contentType: "image/png", view: { kind: "image", uri: poster },
});
export const getShopChat = async () => ({
  chat: { unread: 0, status: "open", reminder: SHOP_CHAT_REMINDER },
  messages: [
    [true, "How does the yellow look on matte paper?"],
    [false, "It’s a little softer than on screen. The navy text is easy to read."],
    [true, "That sounds right for our market flyers. Thank you!"],
    [false, "Great! We’ll use the matte finish."],
  ].map(([mine, body], index) => ({
    mine, body, id: String(index + 1), attachments: [],
    senderLabel: mine ? "Client" : "Print shop",
    createdAt: "2026-08-14T09:" + (14 + index) + ":00+08:00",
  })),
});
