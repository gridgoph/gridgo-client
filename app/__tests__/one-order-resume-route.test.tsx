import { act, render, screen } from "@testing-library/react-native";

import TabsLayout from "@/app/(tabs)/_layout";
import { redirectSystemPath } from "@/app/+native-intent";
import ServiceRoute from "@/app/services";
import { placeFor, useOrderResume } from "@/store/orderResume";
import { usePlatformSettings } from "@/store/platformSettings";
import { useSession } from "@/store/session";
import { flowSettings, setFlows } from "@/test/flowSwitches";
import { renderScreen } from "@/test/renderScreen";

const mockRouter = { push: jest.fn(), back: jest.fn(), replace: jest.fn() };
let mockParams: Record<string, string> = {};
jest.mock("expo-router", () => {
  const Tabs = Object.assign(() => null, { Screen: () => null });
  return {
    Redirect: ({ href }: { href: unknown }) => {
      const { Text } = jest.requireActual("react-native");
      return <Text testID="redirect">{JSON.stringify(href)}</Text>;
    },
    Stack: { Screen: () => null },
    Tabs,
    useFocusEffect: (effect: () => void) => jest.requireActual("react").useEffect(effect, [effect]),
    useLocalSearchParams: () => mockParams,
    usePathname: () => "/home",
    useRouter: () => mockRouter,
  };
});
jest.mock("expo-router/react-navigation", () => ({ usePreventRemove: () => undefined }));
jest.mock("@/hooks/useMembershipMatches", () => ({ useMembershipMatches: () => undefined }));
jest.mock("@/components/orderFlow/RequestEntry", () => ({
  ...jest.requireActual("@/components/orderFlow/RequestEntry"),
  RequestEntry: ({ id }: { id: string }) => {
    const { Text } = jest.requireActual("react-native");
    return <Text>{"Older request " + id}</Text>;
  },
}));
jest.mock("@/components/oneOrder/Order", () => ({
  Order: ({ requestId }: { requestId: string }) => {
    const { Text } = jest.requireActual("react-native");
    return <Text>{"Request " + requestId}</Text>;
  },
}));

const load = usePlatformSettings.getState().load;
const frame = () => act(() => new Promise<void>((done) => setTimeout(done, 40)));
beforeEach(() => {
  mockRouter.push.mockClear();
  useOrderResume.getState().reset();
  useOrderResume.setState({ hydrated: true });
  useSession.setState({ user: { id: "client_1", role: "client" } as never });
});
afterAll(() => usePlatformSettings.setState({ load }));

it("opens a sent request from a cold link once GRIDGO's settings arrive", async () => {
  let answer = () => {};
  usePlatformSettings.setState({ settings: null, load: jest.fn(() => new Promise((done) => {
    answer = () => { setFlows({ one: true }); done(flowSettings({ one: true })); };
  })) as never });
  mockParams = { one: "1", requestId: "ofr_1" };
  await renderScreen(<ServiceRoute />);
  expect(screen.queryByText(/paused/i)).toBeNull();
  await act(async () => answer());
  expect(screen.getByText("Request ofr_1")).toBeTruthy();
});

// Without `one=1` the link went to the categories before GRIDGO had said which switches are on.
it.each([
  ["opens the big order it is", { one: true, big: true }, "Older request ofr_1"],
  ["goes to the categories when both are off", {}, null],
])("waits for the settings on a cold link without one=1, then %s", async (_what, flows, shown) => {
  let answer = () => {};
  usePlatformSettings.setState({ settings: null, load: jest.fn(() => new Promise((done) => {
    answer = () => { setFlows(flows); done(flowSettings(flows)); };
  })) as never });
  mockParams = { requestId: "ofr_1" };
  await renderScreen(<ServiceRoute />);
  expect(screen.queryByTestId("redirect")).toBeNull();
  await act(async () => answer());
  if (shown) expect(screen.getByText(shown)).toBeTruthy();
  else expect(screen.getByTestId("redirect").props.children).toBe(JSON.stringify("/request/category"));
});

it("takes the client back to their request from the tab shell", async () => {
  useOrderResume.setState({ owner: "client_1", place: { request: "ofr_1" } });
  setFlows({ one: true });
  await render(<TabsLayout />);
  await frame();
  expect(mockRouter.push).toHaveBeenCalledWith({ pathname: "/services", params: { one: "1", requestId: "ofr_1" } });
  expect(placeFor("client_1")).toEqual({ request: "ofr_1" });
});

it("holds a request link that opens the app while nobody is signed in yet", () => {
  useSession.setState({ user: null });
  expect(redirectSystemPath({ path: "/services?one=1&requestId=ofr_1", initial: true })).toBe("/services?one=1&requestId=ofr_1");
  expect(useOrderResume.getState().link).toEqual({ requestId: "ofr_1", one: "1" });
});
