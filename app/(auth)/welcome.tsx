import { WelcomePrints } from "@/components/onboarding/WelcomePrints";
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { ScrollView, Text, View } from "react-native";

import { AuthLandingRedirect, useAuthLanding } from "@/components/AuthLandingRedirect";
import { ErrorState } from "@/components/ErrorState";
import { Screen } from "@/components/Screen";
import { GridgoLogo } from "@/components/GridgoLogo";
import { PrimaryButton } from "@/components/PrimaryButton";
import { SecondaryButton } from "@/components/SecondaryButton";
import { staysOnAuthScreen } from "@/lib/authLanding";
import { CONNECTION_ERROR_MESSAGE } from "@/lib/connectionError";
import { useSession } from "@/store/session";
import { signupInterrupted } from "@/store/signupFlow";

const login = "/(auth)/login" as const;

/**
 * Square at most, never taller than the room left over, and never so small it
 * stops reading as a picture. Below this floor the page scrolls instead.
 */
const WELCOME_ILLUSTRATION = { flex: 1, width: "100%", maxWidth: 480, maxHeight: 480, minHeight: 140, alignSelf: "center" } as const;

export default function WelcomeScreen() {
  const router = useRouter();
  const landing = useAuthLanding();
  const error = useSession((state) => state.error);
  const serviceDown = useSession((state) => state.signInServiceDown);
  const reconnecting = useSession((state) => state.reconnecting);
  const [interrupted, setInterrupted] = useState(false);
  useFocusEffect(useCallback(() => {
    let active = true;
    void signupInterrupted().then((pending) => {
      if (active) setInterrupted(pending);
    });
    return () => { active = false; };
  }, []));

  if (!staysOnAuthScreen(landing)) return <AuthLandingRedirect landing={landing} />;
  if (error) {
    return <AuthLandingRedirect landing={landing} whenSignedOut={login} />;
  }

  return (
    <Screen edges={["top", "bottom"]}>
      <ScrollView
        contentContainerStyle={{ flexGrow: 1 }}
        contentInsetAdjustmentBehavior="automatic"
      >
        <View className="min-h-full justify-between gap-4 py-4">
          <View className="gg-page"><GridgoLogo size={30} /></View>

          {/* The picture takes the height the words and buttons leave: on a
              360x740 phone a fixed square pushed Sign Up off the screen. */}
          <View testID="welcome-illustration" style={WELCOME_ILLUSTRATION} accessible accessibilityRole="image" accessibilityLabel="Stickers, a tarpaulin, documents and a shirt, printed by local shops">
            <View className="absolute inset-0"><WelcomePrints /></View>
          </View>

          <View className="gg-page gap-6 pb-2">
            <View className="items-center gap-3">
              <Text
                className="w-full text-center text-h1 text-text-primary"
                accessibilityRole="header"
                maxFontSizeMultiplier={1.5}
              >
                Print with a local shop
              </Text>
              <Text className="w-full max-w-80 text-center text-body-lg text-text-secondary">
                Send a file and find a printer that fits your deadline and budget.
              </Text>
            </View>

            {serviceDown ? (
              <ErrorState
                label="Could not connect"
                body={CONNECTION_ERROR_MESSAGE}
                retryLabel={reconnecting ? "Trying again…" : "Try again"}
                onRetry={() => useSession.getState().requestClerkSync()}
              />
            ) : null}

            <View className="gap-3">
              <PrimaryButton
                label={interrupted ? "Finish signing up" : "Sign Up"}
                onPress={() => router.push("/(auth)/signup")}
              />
              <SecondaryButton
                label="Already have an account"
                onPress={() => router.push("/(auth)/login")}
              />
            </View>
          </View>
        </View>
      </ScrollView>
    </Screen>
  );
}
