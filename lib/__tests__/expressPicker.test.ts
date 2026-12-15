import { Platform } from "react-native";
import { androidPicker, pickForAttempt } from "@/lib/expressPicker";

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
  await expect(pickForAttempt(picker, "b", ["application/pdf"], 20)).rejects.toThrow();
});
