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
  clearPending(): Promise<void>;
  discard(uri: string): Promise<void>;
};

/** Older binaries, Expo Go and the other platforms keep Expo's document picker. */
export function androidPicker() {
  return Platform.OS === "android" ? requireOptionalNativeModule<AndroidPicker>("GridgoPicker") : null;
}

export async function pickForAttempt(
  picker: Pick<AndroidPicker, "pick">,
  attemptId: string,
  types: string[],
  limit: number,
): Promise<PickResult> {
  const answer = await picker.pick(attemptId, types, limit);
  if ("failed" in answer) throw new Error(PICK_READ_ERROR);
  return answer;
}

export const PICK_READ_ERROR = "That file could not be read. Try picking it again.";

/** Only GridgoPicker creates these. Never delete another picker's files. */
export function isPickerCopy(uri: string): boolean {
  return /^file:\/\/\/[^?#]+\/cache\/gridgo-picker\/pick-?\d+\.tmp$/.test(uri) && !uri.includes("..");
}

export function discardPickerCopy(uri?: string) {
  if (uri && isPickerCopy(uri)) void androidPicker()?.discard(uri).catch(() => undefined);
}

export function clearPendingPicks() {
  void androidPicker()?.clearPending().catch(() => undefined);
}
