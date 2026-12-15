import { Moon, Sun } from "lucide-react-native";
import { View } from "react-native";

import { HeaderIconButton } from "@/components/HeaderIconButton";
import { HeaderNotificationBell } from "@/components/HeaderNotificationBell";
import { useThemeName } from "@/hooks/useTheme";
import { useSession } from "@/store/session";
import { useThemeStore } from "@/store/theme";

function ServiceHeaderActions() {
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

// The stack calls headerRight inline. Keep hooks inside a React component.
export const serviceHeaderRight = () => <ServiceHeaderActions />;
