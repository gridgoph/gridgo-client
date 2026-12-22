import { useState } from "react";

import { AppearanceSheet } from "@/components/AppearanceSheet";
import { HeaderIconButton } from "@/components/HeaderIconButton";
import { useThemeName } from "@/hooks/useTheme";

/** The icon shows the resolved theme. The sheet selects the saved preference. */
export function HeaderThemeButton() {
  const theme = useThemeName();
  const [open, setOpen] = useState(false);
  return (
    <>
      <HeaderIconButton icon={theme} accessibilityLabel="Choose theme" onPress={() => setOpen(true)} />
      <AppearanceSheet open={open} onClose={() => setOpen(false)} />
    </>
  );
}
