import { requireOptionalNativeModule } from "expo-modules-core";
import { Platform } from "react-native";

export type PickedAsset = {
  uri: string;
  name: string;
  mimeType?: string | null;
  size?: number;
  file?: Blob;
};

export type PickResult = { canceled: true } | { canceled: false; assets: PickedAsset[] };
type Answer = PickResult | { failed: true };

type AndroidPicker = {
  pick(attemptId: string, types: string[], limit: number): Promise<Answer>;
  takeResult(attemptId: string): Promise<Answer | null>;
};

/** Older binaries, Expo Go and the other platforms keep Expo's document picker. */
export function androidPicker() {
  return Platform.OS === "android" ? requireOptionalNativeModule<AndroidPicker>("GridgoPicker") : null;
}

export async function pickForAttempt(
  picker: AndroidPicker,
  attemptId: string,
  types: string[],
  limit: number,
): Promise<PickResult> {
  const answer = await picker.pick(attemptId, types, limit);
  if ("failed" in answer) throw new Error("Could not read the selection");
  return answer;
}
