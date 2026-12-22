import { fireEvent, screen } from "@testing-library/react-native";

import JoinOrgScreen from "@/app/my-orgs/join";
import { QR_CAMERA_BLOCKED } from "@/lib/qrCamera";
import { cameraMock } from "@/test/cameraMock";
import { renderScreen } from "@/test/renderScreen";

jest.mock("expo-router", () => {
  const router = { push: jest.fn() };
  return { useRouter: () => router };
});
jest.mock("expo-camera", () => jest.requireActual("@/test/cameraMock").expoCameraModule());

it("a camera turned off for good offers Settings beside the picture and the link", async () => {
  cameraMock.permission = { granted: false, canAskAgain: false };
  await renderScreen(<JoinOrgScreen />);
  fireEvent.press(screen.getByText("Scan the QR"));
  expect(await screen.findByText(QR_CAMERA_BLOCKED)).toBeTruthy();
  expect(screen.getByText("Open Settings")).toBeTruthy();
  expect(screen.getByText("Choose a picture of the QR")).toBeTruthy();
});
