import ExpressScreen from "@/app/express/index";
import type { PlatformSettings } from "@/lib/api";
import { useExpress } from "@/store/express";
import { usePlatformSettings } from "@/store/platformSettings";
import { renderScreen } from "@/test/renderScreen";

jest.mock("expo-router", () => ({
  useRouter: () => ({ push: jest.fn(), back: jest.fn(), replace: jest.fn(), dismiss: jest.fn() }),
  useLocalSearchParams: () => ({ scanCopy: "1" }),
  useFocusEffect: jest.fn(),
  Stack: { Screen: () => null },
}));
jest.mock("expo-router/react-navigation", () => ({ usePreventRemove: jest.fn() }));
// The steps themselves are not under test here: only what the link starts.
jest.mock("@/components/express/FilesStep", () => ({ FilesStep: () => null }));
jest.mock("@/hooks/useScreenFocused", () => ({ useScreenFocused: () => true }));
jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  listAddresses: jest.fn(async () => []),
  getSettings: jest.fn(() => new Promise(() => undefined)),
  listMyExpressGroups: jest.fn(async () => []),
}));

const SETTINGS = { deliveryFeeBands: [], serviceFeeRateBps: 0, issueWindowHours: 24 } as unknown as PlatformSettings;

it.each([
  ["no scanAndCopy at all, as from an older API", SETTINGS, false],
  ["Scan and Copy on", { ...SETTINGS, scanAndCopy: { enabled: true, minimumScanFeeMinor: 500 } }, true],
])("opens the Scan and Copy link with settings that have %s", async (_name, settings, starts) => {
  useExpress.getState().reset();
  usePlatformSettings.setState({ settings });
  const view = await renderScreen(<ExpressScreen />);
  expect(useExpress.getState().paperOriginal != null).toBe(starts);
  await view.unmount();
});
