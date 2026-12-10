import { fireEvent, screen } from "@testing-library/react-native";

import JoinOrgScreen from "@/app/my-orgs/join";
import { QR_CAMERA_DENIED } from "@/lib/qrCamera";
import { cameraMock } from "@/test/cameraMock";
import { renderScreen } from "@/test/renderScreen";

jest.mock("expo-router", () => {
  const router = { push: jest.fn() };
  return { useRouter: () => router };
});
jest.mock("expo-camera", () => require("@/test/cameraMock").expoCameraModule());

it("a refused camera points at the picture and the link, which still work", async () => {
  cameraMock.permission = { granted: false, canAskAgain: true };
  await renderScreen(<JoinOrgScreen />);
  fireEvent.press(screen.getByText("Scan the QR"));
  expect(await screen.findByText(QR_CAMERA_DENIED)).toBeTruthy();
  expect(screen.queryByText("Point the camera at your org’s QR")).toBeNull();
  expect(screen.getByText("Choose a picture of the QR")).toBeTruthy();
  expect(screen.getByLabelText("Invite link")).toBeTruthy();
  expect(screen.queryByText("Open Settings")).toBeNull();
});
