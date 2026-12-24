import { act, fireEvent } from "@testing-library/react-native";
import { router, Stack, usePathname } from "expo-router";
import { renderRouter, screen } from "expo-router/testing-library";
import { Text } from "react-native";

import OnboardingScreen from "@/app/onboarding";
import { useFirstPrint } from "@/store/firstPrint";
import { usePriorities } from "@/store/priorities";

// Expo's router helper swaps in a cut-down Reanimated. This screen needs the library's own Jest setup.
jest.mock("expo-linking", () => ({ ...jest.requireActual("expo-linking"), createURL: (path: string) => path }));
Object.assign(jest.requireMock("react-native-reanimated"), jest.requireActual("react-native-reanimated"));

/** The last button, on the real router: what it opens, and what is under it. */
const page = (name: string) => function Page() { return <Text>{name}</Text>; };

function Where() { return <Text testID="where">{usePathname()}</Text>; }
const where = () => screen.getByTestId("where").props.children;

async function open(initialUrl: string) {
  await renderRouter({
    _layout: () => <><Stack screenOptions={{ headerShown: false }} /><Where /></>,
    index: page("launcher"),
    "(tabs)/home": page("home"),
    settings: page("settings"),
    onboarding: OnboardingScreen,
    services: page("services"),
    "docs": page("documents"),
    "request/category": page("all categories"),
    "request/[category]": page("category"),
  }, { initialUrl });
}

const press = (name: string | RegExp) => fireEvent.press(screen.getByRole("button", { name }));

async function finish(answer: RegExp | null) {
  if (answer) await fireEvent.press(screen.getByRole("radio", { name: answer }));
  await press(answer ? "Next" : "Not sure yet");
  for (let i = 0; i < 3; i++) await press("Next");
  await press(/^(Not now|Next)$/);
  await press("Done");
}

beforeEach(() => {
  useFirstPrint.setState({ owner: null, category: null });
  usePriorities.setState({ ranking: ["quality", "speed", "cost", "distance"], loaded: true, saving: false, saveError: null });
});

it("starts the chosen category with Home under it", async () => {
  await open("/onboarding?returnTo=home");
  await finish(/Merch/);
  await press("Start with Merch");
  expect(where()).toBe("/request/corporate_event_merch");
  await act(async () => { router.back(); });
  expect(where()).toBe("/home");
  expect(router.canGoBack()).toBe(false);
});

it("starts from every category when nothing was picked", async () => {
  await open("/onboarding?returnTo=home");
  await finish(null);
  await press("Start my first print");
  expect(where()).toBe("/request/category");
});

it("puts Settings under the print after a replay", async () => {
  await open("/settings");
  await act(async () => { router.push("/onboarding?returnTo=settings"); });
  await finish(/Docs/);
  await press("Start with Docs");
  expect(where()).toBe("/docs");
  await act(async () => { router.back(); });
  expect(where()).toBe("/settings");
  expect(router.canGoBack()).toBe(false);
});
