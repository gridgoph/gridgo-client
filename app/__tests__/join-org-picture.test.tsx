import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import { Camera } from "expo-camera";

import JoinOrgScreen from "@/app/my-orgs/join";
import type { QrPictureReaderProps } from "@/components/QrPictureReader";
import { QR_CAMERA_BLOCKED } from "@/lib/qrCamera";
import { cameraMock } from "@/test/cameraMock";
import { JOIN_TOKEN } from "@/test/membershipFixtures";
import { renderScreen } from "@/test/renderScreen";

let mockReader: QrPictureReaderProps | null = null;
const mockPush = jest.fn();
jest.mock("expo-router", () => ({ useRouter: () => ({ push: mockPush }) }));
jest.mock("expo-camera", () => jest.requireActual("@/test/cameraMock").expoCameraModule());
jest.mock("@/components/QrPictureReader", () => ({
  QrPictureReader: (props: QrPictureReaderProps) => {
    mockReader = props;
    return null;
  },
}));
jest.mock("@/lib/pickImage", () => ({ pickImage: jest.fn(async () => ({ asset: { uri: "file:///qr.png", name: "qr.png" } })) }));
jest.mock("@/lib/receiptOcrRecognize", () => ({ imageUriToDataUrl: jest.fn(async () => "data:image/png;base64,QR") }));

beforeEach(() => {
  jest.clearAllMocks();
  mockReader = null;
});

async function openPictureInvite() {
  await fireEvent.press(screen.getByText("Choose a picture of the QR"));
  await waitFor(() => expect(mockReader?.dataUrl).toBe("data:image/png;base64,QR"));
  await act(async () => mockReader!.onResult({ type: "result", text: `gridgoclient://join/${JOIN_TOKEN}` }));
  expect(mockPush).toHaveBeenCalledTimes(1);
  expect(mockPush).toHaveBeenCalledWith({ pathname: "/join/[token]", params: { token: JOIN_TOKEN, source: "qr" } });
}

it("opens a picked QR invite without asking for camera permission", async () => {
  await renderScreen(<JoinOrgScreen />);
  await openPictureInvite();
  expect(Camera.requestCameraPermissionsAsync).not.toHaveBeenCalled();
});

it("still opens a picked QR invite when camera access is blocked", async () => {
  cameraMock.permission = { granted: false, canAskAgain: false };
  await renderScreen(<JoinOrgScreen />);
  await fireEvent.press(screen.getByText("Scan the QR"));
  expect(await screen.findByText(QR_CAMERA_BLOCKED)).toBeTruthy();
  await openPictureInvite();
  expect(Camera.requestCameraPermissionsAsync).toHaveBeenCalledTimes(1);
});
