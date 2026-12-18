import { Image } from "expo-image";
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { ScrollView, Text, View } from "react-native";

import { AuthLandingRedirect, useAuthLanding } from "@/components/AuthLandingRedirect";
import { Screen } from "@/components/Screen";
import { GridgoLogo } from "@/components/GridgoLogo";
import { PrimaryButton } from "@/components/PrimaryButton";
import { SecondaryButton } from "@/components/SecondaryButton";
import { staysOnAuthScreen } from "@/lib/authLanding";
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
        <View className="gg-page min-h-full justify-between gap-8 py-6">
          <GridgoLogo size={30} />

          {/* The picture takes the height the words and buttons leave: on a
              360x740 phone a fixed square pushed Sign Up off the screen. */}
          <View className="min-h-0 flex-1 items-center justify-center">
            <Image
              testID="welcome-illustration"
              source={require("@/assets/illustrations/welcome.png")}
              contentFit="contain"
              style={WELCOME_ILLUSTRATION}
              accessibilityLabel="A GRIDGO operator checking a printed invoice against the job on screen"
            />
          </View>

          <View className="gap-6 pb-2">
            <View className="items-center gap-3">
              {/* Display type is already large: at text 2.0 "anything." filled the line and was
                  cut. Up to 1.5x it still grows, and every word fits a 320pt phone. */}
              {/* The full column, centred: a box as wide as Android measured the words cut the last
                  one ("rest.") when the drawn face came out a fraction wider. */}
              <Text
                className="w-full max-w-80 text-center text-display font-black text-text-primary"
                accessibilityRole="header"
                maxFontSizeMultiplier={1.5}
              >
                Print anything.{"\n"}We’ll handle the rest.
              </Text>
              <Text className="w-full max-w-80 text-center text-body-lg text-text-secondary">
                Send a file, pick a shop near you, pick it up.
              </Text>
            </View>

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
