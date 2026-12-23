import { Header, HeaderTitle, getHeaderTitle } from "expo-router/react-navigation";
import type { ComponentProps } from "react";
import { useSafeAreaInsets } from "react-native-safe-area-context";

// Preserve the native heading role and full accessible label. A modest
// reduction is enough for most longer names at larger system text settings.
function fitTitle(props: ComponentProps<typeof HeaderTitle>) {
  return <HeaderTitle {...props} adjustsFontSizeToFit minimumFontScale={0.8} />;
}

/**
 * Owns the Android header's top safe area under edge-to-edge.
 *
 * Use the React Navigation Header in place of the native toolbar so the status
 * inset is applied once, through headerStatusBarHeight. The fill extends behind
 * the system icons; the title row begins below them. Do not add top padding to
 * this wrapper. components/__tests__/PushedStackHeader.test.tsx pins the inset
 * passed to Header; route selection belongs to lib/navigationHeaders.ts.
 */
export function PushedStackHeader({
  options,
  route,
  back,
}: {
  options: { title?: string };
  route: { name: string };
  back?: { title: string | undefined; href: string | undefined };
}) {
  const insets = useSafeAreaInsets();
  const header = options as ComponentProps<typeof Header>;

  return (
    <Header
      {...header}
      // The default right container reserves a single button. Measure the
      // whole action row first so larger titles cannot run under the bell.
      headerRightContainerStyle={header.headerRightContainerStyle ?? { flexGrow: 0, flexBasis: "auto", flexShrink: 0 }}
      headerTitleContainerStyle={header.headerTitleContainerStyle ?? {
        flexGrow: 1, flexShrink: 1, flexBasis: 0, minWidth: 0, marginEnd: 8,
      }}
      headerTitle={typeof header.headerTitle === "function" ? header.headerTitle : fitTitle}
      title={getHeaderTitle(options, route.name)}
      back={back}
      headerStatusBarHeight={insets.top}
    />
  );
}
