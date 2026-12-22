import { router } from "expo-router";
import { ChevronRight, X } from "lucide-react-native";
import { Text, View } from "react-native";
import { Pressable } from "@/components/Pressable";

import { useThemeColors } from "@/hooks/useTheme";
import { PrintSticker } from "@/components/PrintSticker";
import { joinTitles, legalDocumentHref, noticeHeading, unseenNotices } from "@/lib/legal";
import { legalGateFor, useLegalConsent } from "@/store/legalConsent";
import { useLegalNotices } from "@/store/legalNotices";
import { useSession } from "@/store/session";

const NO_SEEN: string[] = [];
const NONE: never[] = [];

/**
 * An editorial change to a document: said once on Home, never blocking.
 *
 * gridgo-api sends these as `notices` beside the blocking list and leaves it to
 * the app to remember which it has shown. Reading or closing it is that
 * memory, per account on this phone; nothing is recorded server-side and no
 * box is ticked.
 */
/** Whether `LegalNoticeBanner` draws anything for the signed-in account. */
export function useLegalNoticeShowing(): boolean {
  const userId = useSession((state) => state.user?.id ?? null);
  const notices = useLegalConsent((state) =>
    legalGateFor(state, userId) === "clear" ? state.notices : NONE,
  );
  const hydrated = useLegalNotices((state) => state.hydrated);
  const seen = useLegalNotices((state) => (userId ? state.seen[userId] : undefined) ?? NO_SEEN);
  return Boolean(userId) && hydrated && unseenNotices(notices, seen).length > 0;
}

export function LegalNoticeBanner({ className }: { className?: string }) {
  const colors = useThemeColors();
  const userId = useSession((state) => state.user?.id ?? null);
  const notices = useLegalConsent((state) =>
    legalGateFor(state, userId) === "clear" ? state.notices : NONE,
  );
  const hydrated = useLegalNotices((state) => state.hydrated);
  const seen = useLegalNotices((state) => (userId ? state.seen[userId] : undefined) ?? NO_SEEN);

  const fresh = hydrated ? unseenNotices(notices, seen) : [];
  if (!userId || fresh.length === 0) return null;

  const done = () => useLegalNotices.getState().markSeen(userId, fresh.map((doc) => doc.id));

  const title = noticeHeading(fresh);
  return (
    <View className={className}>
      <View className="gg-card-flush flex-row items-center pr-1">
        <Pressable
          onPress={() => {
            done();
            if (fresh.length === 1) router.push(legalDocumentHref(fresh[0]));
            else router.push({ pathname: "/legal", params: { from: "notices" } });
          }}
          accessibilityRole="link"
          accessibilityLabel={fresh.length === 1 ? title : `${title}. ${joinTitles(fresh)}`}
          accessibilityHint="Read policies. No agreement needed."
          className="gg-touch min-w-0 flex-1 flex-row items-center gap-3 py-3 pl-3 pr-2 active:opacity-60"
        >
          <PrintSticker name="shield" size={36} />
          <View className="min-w-0 flex-1 gap-0.5">
            <Text className="text-button text-text-primary">{title}</Text>
            <Text className="text-caption text-text-secondary">No agreement needed</Text>
          </View>
          <ChevronRight size={18} color={colors.textSecondary} aria-hidden />
        </Pressable>
        <View className="h-6 w-px bg-outline" />
        <Pressable
          onPress={done}
          accessibilityRole="button"
          accessibilityLabel="Dismiss the policy notice"
          className="gg-touch items-center justify-center active:opacity-60"
        >
          <X size={18} color={colors.textSecondary} aria-hidden />
        </Pressable>
      </View>
    </View>
  );
}
