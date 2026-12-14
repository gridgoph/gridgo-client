import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import { Camera } from "expo-camera";

import JoinOrgScreen from "@/app/my-orgs/join";
import { QR_CAMERA_DENIED } from "@/lib/qrCamera";
import { cameraMock } from "@/test/cameraMock";
import { JOIN_TOKEN } from "@/test/membershipFixtures";
import { renderScreen } from "@/test/renderScreen";

const mockPush = jest.fn();
jest.mock("expo-router", () => ({ useRouter: () => ({ push: mockPush }) }));
jest.mock("expo-camera", () => jest.requireActual("@/test/cameraMock").expoCameraModule());

it("asks only on Scan and opens a pasted invite after camera permission is denied", async () => {
  cameraMock.permission = { granted: false, canAskAgain: true };
  await renderScreen(<JoinOrgScreen />);
  expect(Camera.requestCameraPermissionsAsync).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByText("Scan the QR"));
  expect(await screen.findByText(QR_CAMERA_DENIED)).toBeTruthy();
  expect(Camera.requestCameraPermissionsAsync).toHaveBeenCalledTimes(1);
  expect(screen.queryByText("Point the camera at your org’s QR")).toBeNull();
  expect(screen.getByText("Choose a picture of the QR")).toBeTruthy();
  expect(screen.queryByText("Open Settings")).toBeNull();

  await fireEvent.changeText(screen.getByLabelText("Invite link"), `gridgoclient://join/${JOIN_TOKEN}`);
  await waitFor(() => expect(screen.getByLabelText("Invite link").props.value).toContain(JOIN_TOKEN));
  await fireEvent.press(screen.getByText("Continue"));
  expect(mockPush).toHaveBeenCalledTimes(1);
  expect(mockPush).toHaveBeenCalledWith({ pathname: "/join/[token]", params: { token: JOIN_TOKEN, source: "link" } });
  expect(Camera.requestCameraPermissionsAsync).toHaveBeenCalledTimes(1);
});
