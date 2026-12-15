import { Platform } from "react-native";
import { androidPicker, clearPendingPicks, discardPickerCopy, isPickerCopy, pickForAttempt } from "@/lib/expressPicker";

const mockProbe = jest.fn();
jest.mock("expo-modules-core", () => ({ requireOptionalNativeModule: (name: string) => mockProbe(name) }));

it("leaves iOS, web and Android binaries without the activity on the ordinary picker", () => {
  const original = Platform.OS;
  try {
    for (const os of ["ios", "web"] as const) {
      Platform.OS = os;
      expect(androidPicker()).toBeNull();
    }
    expect(mockProbe).not.toHaveBeenCalledWith("GridgoPicker");
    Platform.OS = "android";
    mockProbe.mockReturnValueOnce(null);
    expect(androidPicker()).toBeNull();
    expect(mockProbe).toHaveBeenCalledWith("GridgoPicker");
  } finally {
    Platform.OS = original;
  }
});

it("passes the attempt, types and selection limit through and distinguishes failure from cancel", async () => {
  const pick = jest.fn().mockResolvedValueOnce({ canceled: true }).mockResolvedValueOnce({ failed: true });
  const picker = { pick, takeResult: jest.fn() };
  await expect(pickForAttempt(picker, "a", ["image/png"], 1)).resolves.toEqual({ canceled: true });
  expect(pick).toHaveBeenCalledWith("a", ["image/png"], 1);
  await expect(pickForAttempt(picker, "b", ["application/pdf"], 20)).rejects.toThrow("That file could not be read. Try picking it again.");
});

it("only discards private picker cache files and can clear the account's outstanding copies", async () => {
  const original = Platform.OS;
  const discard = jest.fn(async () => undefined);
  const clearPending = jest.fn(async () => undefined);
  try {
    Platform.OS = "android";
    mockProbe.mockReturnValue({ discard, clearPending });
    for (const uri of ["file:///data/app/cache/pick12.tmp", "file:///data/app/cache/gridgo-picker/../pick1.tmp",
      "content://cache/gridgo-picker/pick1.tmp", "file:///data/app/cache/gridgo-picker/file.tmp"]) {
      expect(isPickerCopy(uri)).toBe(false);
      discardPickerCopy(uri);
    }
    const copy = "file:///data/user/0/example/cache/gridgo-picker/pick-123.tmp";
    discardPickerCopy(copy);
    expect(discard).toHaveBeenCalledTimes(1);
    expect(discard).toHaveBeenCalledWith(copy);
    clearPendingPicks();
    expect(clearPending).toHaveBeenCalledTimes(1);
  } finally {
    Platform.OS = original;
  }
});
