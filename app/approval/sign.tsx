import { useLocalSearchParams, useRouter } from "expo-router";
import { useMemo, useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";

import { ErrorState } from "@/components/ErrorState";
import { PrimaryButton } from "@/components/PrimaryButton";
import { Screen } from "@/components/Screen";
import { SecondaryButton } from "@/components/SecondaryButton";
import { SignaturePad } from "@/components/SignaturePad";
import { APPROVAL_MEANING, APPROVAL_STATEMENT } from "@/lib/approvalProof";
import { ORDERS_TAB } from "@/lib/receipt";
import { signatureIsBlank, type Signature } from "@/lib/signature";
import { useApproval } from "@/store/approval";
import { useSession } from "@/store/session";

/** A signature belongs to one person and the exact version they reviewed. */
export default function SignApprovalScreen() {
  const router = useRouter();
  const { scope, reviewed } = useLocalSearchParams<{ scope?: string; reviewed?: string }>();
  const owner = useSession((state) => state.user?.id);
  if (!scope || !reviewed) {
    return (
      <Screen edges={["left", "right", "bottom"]}>
        <ScrollView contentContainerClassName="gg-page pb-8 pt-6">
          <ErrorState
            label="Review needed"
            body="Open the order or checkout to review it before signing."
            retryLabel={router.canGoBack() ? "Go back" : "Go to Orders"}
            onRetry={() => router.canGoBack() ? router.back() : router.dismissTo(ORDERS_TAB)}
          />
        </ScrollView>
      </Screen>
    );
  }
  return <SignReview key={JSON.stringify([owner, scope, reviewed])} scope={scope} reviewed={reviewed} />;
}

function SignReview({ scope, reviewed }: { scope: string; reviewed: string }) {
  const router = useRouter();
  const held = useApproval((state) => state.drafts[scope]?.signature);
  const [signature, setSignature] = useState<Signature | null>(null);
  const pageScroll = useMemo(() => Gesture.Native(), []);
  const blank = signatureIsBlank(signature);
  const tooShort = Boolean(signature?.strokes.length) && blank;

  const keep = () => {
    if (!signature || blank) return;
    useApproval.getState().sign(scope, reviewed, signature);
    router.back();
  };

  return (
    <Screen edges={["left", "right", "bottom"]}>
      <GestureDetector gesture={pageScroll}>
        <ScrollView contentContainerClassName="gg-page gap-4 pb-6 pt-4">
          <View className="gap-2">
            <Text accessibilityRole="header" className="text-h3 text-text-primary">{APPROVAL_STATEMENT}</Text>
            <Text className="text-body text-text-secondary">{APPROVAL_MEANING}</Text>
          </View>

          <SignaturePad value={signature} onChange={setSignature} height={200} parentScroll={pageScroll} />
          <Text
            className={tooShort ? "text-caption text-error" : "text-caption text-text-secondary"}
            accessibilityLiveRegion="polite"
          >
            {tooShort
              ? "Too short. Sign your name in the box."
              : held
                ? "This replaces your previous signature."
                : "Only you can give this approval."}
          </Text>

          <View className="gap-3">
            <PrimaryButton label="Use this signature" disabled={blank} onPress={keep} />
            <SecondaryButton
              label="Clear signature"
              disabled={!signature?.strokes.length}
              onPress={() => setSignature(null)}
            />
          </View>
        </ScrollView>
      </GestureDetector>
    </Screen>
  );
}
