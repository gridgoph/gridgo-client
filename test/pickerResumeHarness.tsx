import { PickerResumeCard, usePickerResumeCard } from "@/components/PickerResumeCard";
import { usePickerResume } from "@/store/pickerResume";
import { useSession } from "@/store/session";
import AsyncStorage from "@react-native-async-storage/async-storage";

/** Home's notice slot, alone: the card when there is one. */
export function ResumeSlot() {
  const view = usePickerResumeCard();
  return view ? <PickerResumeCard view={view} /> : null;
}

/**
 * Android ended GRIDGO behind a picker that `who` opened: the record is on
 * disk, memory is gone, and the session restores `who` on the next launch.
 */
export async function killedBehindPicker(orderId = "order_1", who = "u1", launchAs = who) {
  await AsyncStorage.clear();
  useSession.setState({ user: { id: who } as never });
  const attempt = await usePickerResume.getState().begin({ kind: "express_receipt", orderId });
  if (attempt) usePickerResume.getState().launched(attempt);
  // The new process: nothing in memory, the session restores an account.
  useSession.setState({ user: null });
  usePickerResume.setState({ owner: null, attempt: null, offer: null, offerOrder: null });
  useSession.setState({ user: { id: launchAs } as never });
}

export const RESUME_KEY = "gridgo.client.pickerResume.v1";
