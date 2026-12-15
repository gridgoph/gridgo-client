import { Text, View, Pressable } from "react-native";
import type { ReactNode } from "react";
import { Moon, Sun, type LucideIcon } from "lucide-react-native";
import { HeaderIconButton } from "@/components/HeaderIconButton";
import { HeaderNotificationBell } from "@/components/HeaderNotificationBell";
import { useThemeStore } from "@/store/theme";
import { useSession } from "@/store/session";
import { useThemeColors, useThemeName } from "@/hooks/useTheme";
import type { StoredFile } from "@/lib/api";
import { filePageCount } from "@/lib/express";
import { formatFileSize } from "@/lib/upload/limits";

import { linkLabel } from "@/lib/designLink";
import type { Job } from "@/lib/serviceOrder";

export function artworkNames(job: Job, compact = false) {
  return [
    ...job.files.map((f) => (compact ? f.formatCode.toUpperCase() : f.file.originalFilename)),
    ...job.links.map(linkLabel),
  ].join(", ");
}

export function fileDetails(file: StoredFile) {
  const count = filePageCount(file);
  const pages = count && (count === 1 ? "1 page" : count + " pages");
  return [pages, formatFileSize(file.size)].filter(Boolean).join(" · ");
}

export function Mark({ icon: Icon }: { icon: LucideIcon }) {
  const colors = useThemeColors();
  return (
    <View className="h-11 w-11 items-center justify-center rounded-xl bg-surface-variant">
      <Icon size={22} color={colors.ratingInk} aria-hidden />
    </View>
  );
}

export function Steps({ index }: { index: number }) {
  return (
    <View className="gap-1 pb-1">
      <View className="flex-row gap-2">
        {["Files", "Preview", "Shop", "Pay"].map((label, i) => (
          <View key={label} className="flex-1 gap-2">
            <View
              className={i <= Math.max(0, index) ? "h-1 rounded-pill bg-action-yellow" : "h-1 rounded-pill bg-outline"}
            />
            {index >= 0 && (
              <Text className={i === index ? "text-caption font-bold text-text-primary" : "text-caption text-text-muted"}>
                {label}
              </Text>
            )}
          </View>
        ))}
      </View>
      {index < 0 && <Text className="text-caption text-text-muted">Step 1 of 4 · Service</Text>}
    </View>
  );
}

export function Action({
  title,
  sub,
  onPress,
  disabled = false,
}: {
  title: string;
  sub: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      disabled={disabled}
      accessibilityState={{ disabled }}
      onPress={onPress}
      className="min-h-14 items-center justify-center rounded-card bg-action-yellow px-3 py-2"
      style={{ opacity: disabled ? 0.5 : 1 }}
    >
      <Text className="text-center text-body-lg font-bold text-action-yellow-on">{title}</Text>
      <Text className="text-caption text-action-yellow-on">{sub}</Text>
    </Pressable>
  );
}

export function Bar({ children }: { children: ReactNode }) {
  return <View className="gap-3 bg-surface px-4 py-3">{children}</View>;
}

export function ErrorLine({ text, retry }: { text: string; retry?: () => void }) {
  if (!text) return null;
  return (
    <View className="gap-1">
      <Text accessibilityRole="alert" className="text-body text-error">
        {text}
      </Text>
      {retry && (
        <Pressable accessibilityRole="button" onPress={retry} className="min-h-11 justify-center">
          <Text className="text-body font-bold text-brand">Try again</Text>
        </Pressable>
      )}
    </View>
  );
}

export function ServiceHeaderActions() {
  const theme = useThemeName();
  const choose = useThemeStore((s) => s.choose);
  const userId = useSession((s) => s.user?.id ?? null);
  const next = theme === "dark" ? "light" : "dark";
  return (
    <View className="flex-row items-center">
      <HeaderNotificationBell />
      <HeaderIconButton
        icon={next === "dark" ? Moon : Sun}
        accessibilityLabel={"Use " + next + " theme"}
        onPress={() => void choose(next, userId)}
      />
    </View>
  );
}
