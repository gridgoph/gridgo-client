import { act } from "@testing-library/react-native";
import { usePreventRemove } from "expo-router/react-navigation";

import ExpressScreen from "@/app/express/index";
import { holdExpressBack } from "@/lib/expressBack";
import { useExpress } from "@/store/express";
import { renderScreen } from "@/test/renderScreen";

jest.mock("expo-router", () => ({
  useRouter: () => ({ push: jest.fn(), back: jest.fn(), replace: jest.fn(), dismiss: jest.fn() }),
  useLocalSearchParams: () => ({}),
  useFocusEffect: jest.fn(),
  Stack: { Screen: () => null },
}));
jest.mock("expo-router/react-navigation", () => ({ usePreventRemove: jest.fn() }));
// The steps themselves are not under test here: only where Back goes.
jest.mock("@/components/express/PrinterStep", () => ({ PrinterStep: () => null, cancelPrinterLocate: jest.fn() }));
jest.mock("@/hooks/useScreenFocused", () => ({ useScreenFocused: () => true }));
jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  listAddresses: jest.fn(async () => []),
  getSettings: jest.fn(async () => ({})),
  listMyExpressGroups: jest.fn(async () => []),
}));

/*
 * QA 12 Dec 2026, N6. The shop profile is drawn over "Who prints it?", not a
 * route of its own. Android Back closes it through `BackHandler`
 * (express-shop-profile-back.test.tsx); the iOS swipe and the header's back
 * reach the route's `usePreventRemove`, which must close the profile back to
 * the map before it steps back to Preview.
 */
it("closes what is drawn over the map before stepping back", async () => {
  useExpress.getState().reset();
  useExpress.setState({ step: "printer" });
  await renderScreen(<ExpressScreen />);
  const calls = jest.mocked(usePreventRemove).mock.calls;
  const [enabled, onBack] = calls[calls.length - 1]!;
  expect(enabled).toBe(true);

  const closeProfile = jest.fn();
  const release = holdExpressBack(closeProfile);
  await act(async () => onBack({ data: { action: { type: "GO_BACK" } } } as Parameters<typeof onBack>[0]));
  expect(closeProfile).toHaveBeenCalledTimes(1);
  expect(useExpress.getState().step).toBe("printer");

  // Closed, Back steps out of the map as before.
  release();
  await act(async () => onBack({ data: { action: { type: "GO_BACK" } } } as Parameters<typeof onBack>[0]));
  expect(closeProfile).toHaveBeenCalledTimes(1);
  expect(useExpress.getState().step).toBe("preview");
});
