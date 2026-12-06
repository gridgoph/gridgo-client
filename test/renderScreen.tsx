import { render } from "@testing-library/react-native";
import type { ReactElement, ReactNode } from "react";
import { SafeAreaProvider } from "react-native-safe-area-context";

function PhoneSafeArea({ children }: { children: ReactNode }) {
  return (
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 390, height: 844 },
        insets: { top: 47, left: 0, right: 0, bottom: 34 },
      }}
    >
      {children}
    </SafeAreaProvider>
  );
}

/** Render a pushed screen inside a phone-sized safe area. A wrapper, so `rerender` keeps it. */
export function renderScreen(element: ReactElement) {
  return render(element, { wrapper: PhoneSafeArea });
}
