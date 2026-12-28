import { Stack, useRouter } from "expo-router";
import { useEffect } from "react";
import { View } from "react-native";

import { EmptyState } from "@/components/EmptyState";
import { Screen } from "@/components/Screen";
import { usePendingPage } from "@/store/pendingPage";

/** A link the app does not know: say so, and lead back into the app. */
export default function NotFoundScreen() {
  const router = useRouter();
  // The link starts with a page's name but leads to none: Home must not open it again.
  useEffect(() => usePendingPage.getState().clear(), []);
  return (
    <Screen>
      <Stack.Screen options={{ headerShown: false }} />
      <View className="gg-page flex-1 justify-center">
        <EmptyState
          title="This page isn't here"
          body="The link may be old or incomplete."
          actionLabel="Go to Home"
          onAction={() => router.replace("/")}
        />
      </View>
    </Screen>
  );
}
