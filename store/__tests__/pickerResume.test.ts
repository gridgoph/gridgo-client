import AsyncStorage from "@react-native-async-storage/async-storage";

import { usePickerResume } from "@/store/pickerResume";

const KEY = "gridgo.client.pickerResume.v1";

function signIn(id: string) {
  usePickerResume.setState({ userId: id });
}

/** A new process: memory is gone, AsyncStorage is not. */
function restart() {
  usePickerResume.setState({ picking: false, restored: null, lost: null });
}

describe("picker resume store", () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
    restart();
    signIn("u1");
  });

  it("is on disk before the picker opens, and gone once it answers", async () => {
    await usePickerResume.getState().open({ kind: "express_receipt", orderId: "ord_1" });
    expect(usePickerResume.getState().picking).toBe(true);
    expect(JSON.parse((await AsyncStorage.getItem(KEY)) as string)).toMatchObject({ kind: "express_receipt", orderId: "ord_1", userId: "u1" });

    usePickerResume.getState().close();
    expect(usePickerResume.getState().picking).toBe(false);
    await Promise.resolve();
    expect(await AsyncStorage.getItem(KEY)).toBeNull();
  });

  it("gives a restarted app the step once, for the same account", async () => {
    await usePickerResume.getState().open({ kind: "express_files", fileIds: ["f1"], planPreset: null });
    restart();

    const record = await usePickerResume.getState().take("u1");
    expect(record).toMatchObject({ kind: "express_files", fileIds: ["f1"] });
    expect(await usePickerResume.getState().take("u1")).toBeNull();

    expect(usePickerResume.getState().consume((row) => row.kind === "express_receipt")).toBeNull();
    expect(usePickerResume.getState().consume((row) => row.kind === "express_files")).toEqual(record);
    expect(usePickerResume.getState().restored).toBeNull();
  });

  it("drops a step another account opened", async () => {
    await usePickerResume.getState().open({ kind: "express_receipt", orderId: "ord_1" });
    restart();
    expect(await usePickerResume.getState().take("u2")).toBeNull();
    expect(await AsyncStorage.getItem(KEY)).toBeNull();
  });

  it("leaves this run's own record alone while its picker is still open", async () => {
    await usePickerResume.getState().open({ kind: "express_receipt", orderId: "ord_1" });
    expect(await usePickerResume.getState().take("u1")).toBeNull();
    expect(await AsyncStorage.getItem(KEY)).not.toBeNull();
  });
});
