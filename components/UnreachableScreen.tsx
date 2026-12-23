import { Pressable, ScrollView, Text, View } from "react-native";

import { ErrorState } from "@/components/ErrorState";
import { PrimaryButton } from "@/components/PrimaryButton";
import { Screen } from "@/components/Screen";
import { invalidateClerkGridgoSync } from "@/lib/clerkGridgoSync";
import { useLoginFlow } from "@/store/loginFlow";
import { useSession } from "@/store/session";
import { useSignupFlow } from "@/store/signupFlow";

/**
 * GRIDGO, or the sign-in service, could not be reached while opening the app.
 *
 * Nobody was refused, so nothing here signs out: Try again joins the same
 * session, and `useClerkApiSession` keeps trying while this is up.
 */
export function UnreachableScreen({ message }: { message: string }) {
  const reconnecting = useSession((state) => state.reconnecting);
  const openSignInChoices = () => {
    // A join still in flight must not land over the form.
    invalidateClerkGridgoSync();
    useLoginFlow.getState().reset();
    useSignupFlow.getState().reset();
    useSession.getState().chooseAnotherAccount();
  };
  return (
    <Screen edges={["top", "bottom"]}>
      <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: "center" }}>
        <View className="gg-page gap-4 py-6">
          <ErrorState label="Could not connect" body={message} />
          <PrimaryButton
            label={reconnecting ? "Trying again…" : "Try again"}
            disabled={reconnecting}
            onPress={() => useSession.getState().requestClerkSync()}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Use another account"
            onPress={openSignInChoices}
            className="gg-touch items-center justify-center px-1"
          >
            <Text className="text-button text-text-primary">Use another account</Text>
          </Pressable>
        </View>
      </ScrollView>
    </Screen>
  );
}
