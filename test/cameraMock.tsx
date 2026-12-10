/**
 * expo-camera for screen tests: the permission answer is set per test, and the
 * scanner's props are kept so a test can "show" it a QR.
 *
 *   jest.mock("expo-camera", () => require("@/test/cameraMock").expoCameraModule());
 */

type ScannerProps = { onBarcodeScanned?: (result: { data: string }) => void };

export const cameraMock: {
  permission: { granted: boolean; canAskAgain: boolean };
  scanner: ScannerProps | null;
} = { permission: { granted: true, canAskAgain: true }, scanner: null };

export function expoCameraModule() {
  return {
    Camera: { requestCameraPermissionsAsync: jest.fn(async () => cameraMock.permission) },
    CameraView: (props: ScannerProps) => {
      cameraMock.scanner = props;
      return null;
    },
  };
}
