// The native library exposes a view on iOS and a TurboModule on Android.
// Use the installed component names, including on a build without either.
describe("native calendar availability", () => {
  it.each([
    ["ios", true], ["ios", false], ["android", true], ["android", false],
  ] as const)("detects %s, installed %s", (os, installed) => {
    const view = jest.fn((name: string) => installed && name === "RNDateTimePicker");
    const moduleLookup = jest.fn((name: string) => installed && name === "RNCDatePicker");
    const load = jest.fn(() => ({ default: jest.fn(), DateTimePickerAndroid: { open: jest.fn() } }));
    const env = jest.replaceProperty(process, "env", { ...process.env, JEST_WORKER_ID: "" });
    try {
      jest.isolateModules(() => {
        jest.doMock("react-native", () => ({
          Platform: { OS: os }, UIManager: { hasViewManagerConfig: view }, TurboModuleRegistry: { get: moduleLookup },
        }));
        jest.doMock("expo-modules-core", () => ({ requireOptionalNativeModule: () => null }));
        jest.doMock("@react-native-community/datetimepicker", load);
        const { getDateTimePickerNative } = jest.requireActual<typeof import("@/lib/nativeModules")>("@/lib/nativeModules");
        expect(!!getDateTimePickerNative()).toBe(installed);
        expect(load).toHaveBeenCalledTimes(installed ? 1 : 0);
        expect(view).toHaveBeenCalledTimes(os === "ios" ? 1 : 0);
        expect(moduleLookup).toHaveBeenCalledTimes(os === "android" ? 1 : 0);
      });
    } finally {
      env.restore();
    }
  });
});
