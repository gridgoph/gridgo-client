import { screen } from "@testing-library/react-native";

import JoinOrgScreen from "@/app/my-orgs/join";
import { renderScreen } from "@/test/renderScreen";

jest.mock("expo-router", () => ({ useRouter: () => ({ push: jest.fn() }) }));
// A build from before the camera module: the probe finds nothing.
jest.mock("@/lib/nativeModules", () => ({
  ...jest.requireActual("@/lib/nativeModules"),
  getCameraNative: () => null,
}));

it("a build without the camera offers no camera and promises none", async () => {
  await renderScreen(<JoinOrgScreen />);
  expect(screen.queryByText("Scan the QR")).toBeNull();
  expect(screen.queryByText(/camera/i)).toBeNull();
  expect(screen.getByText("Choose a picture of the QR")).toBeTruthy();
  expect(screen.getByLabelText("Invite link")).toBeTruthy();
});
