import ExpressScreen from "@/app/express/index";
import { useExpress } from "@/store/express";
import { renderScreen } from "@/test/renderScreen";

jest.mock("expo-router", () => ({
  useRouter: () => ({ push: jest.fn(), back: jest.fn(), replace: jest.fn(), dismiss: jest.fn() }),
  useLocalSearchParams: () => ({ from: "how-soon" }),
  useFocusEffect: jest.fn(),
  Stack: { Screen: () => null },
}));
jest.mock("expo-router/react-navigation", () => ({ usePreventRemove: jest.fn() }));
// The steps themselves are not under test here: only what the route records.
jest.mock("@/components/express/FilesStep", () => ({ FilesStep: () => null }));
jest.mock("@/hooks/useScreenFocused", () => ({ useScreenFocused: () => true }));
jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  listAddresses: jest.fn(async () => []),
  getSettings: jest.fn(async () => ({})),
  listMyExpressGroups: jest.fn(async () => []),
}));

// Blocker C: Express remembers, for this attempt, that the question opened it.
it("records that the question opened this Express attempt", async () => {
  useExpress.getState().reset();
  await renderScreen(<ExpressScreen />);
  expect(useExpress.getState().openedFrom).toBe("how-soon");
});
