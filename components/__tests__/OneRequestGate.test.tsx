import { act, fireEvent, screen } from "@testing-library/react-native";
import { Text } from "react-native";

import { OneRequestGate } from "@/components/oneOrder/RequestGate";
import { usePlatformSettings } from "@/store/platformSettings";
import { flowSettings } from "@/test/flowSwitches";
import { renderScreen } from "@/test/renderScreen";

jest.mock("expo-router", () => ({ Stack: { Screen: () => null }, useRouter: () => ({}) }));

const load = usePlatformSettings.getState().load;
const opens = <OneRequestGate><Text>The request</Text></OneRequestGate>;
let answer: (one: boolean) => void, fail: () => void, read: jest.Mock;

beforeEach(() => {
  read = jest.fn(() => new Promise((done, stop) => {
    answer = (one) => { const settings = flowSettings({ one }); usePlatformSettings.setState({ settings }); done(settings); };
    fail = () => stop(new Error("offline"));
  }));
  usePlatformSettings.setState({ settings: null, load: read });
});
afterAll(() => usePlatformSettings.setState({ load }));

// A cold start holds no switch, and the request read as "paused" for good.
it("waits for GRIDGO's answer on a cold start, then opens the request", async () => {
  await renderScreen(opens);
  expect(read).toHaveBeenCalledWith({ refresh: true });
  expect(screen.getByLabelText("Checking request")).toBeTruthy();
  expect(screen.queryByText(/paused/i)).toBeNull();
  await act(async () => answer(true));
  expect(screen.getByText("The request")).toBeTruthy();
});

it("says paused only once GRIDGO answers that the flow is off", async () => {
  await renderScreen(opens);
  await act(async () => answer(false));
  expect(screen.getByText(/paused/i)).toBeTruthy();
});

it("offers to try again when the settings can't be read", async () => {
  await renderScreen(opens);
  await act(async () => fail());
  expect(screen.getByText("Couldn’t open this request.")).toBeTruthy();
  expect(screen.queryByText(/paused/i)).toBeNull();
  await fireEvent.press(screen.getByRole("button"));
  expect(read).toHaveBeenCalledTimes(2);
});
