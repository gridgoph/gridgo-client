import { cameraRefusal, joinQrCardLine, QR_CAMERA_BLOCKED, QR_CAMERA_DENIED } from "@/lib/qrCamera";

it("opens the camera only when it is allowed", () => {
  expect(cameraRefusal({ granted: true, canAskAgain: true })).toBeNull();
  expect(cameraRefusal({ granted: false, canAskAgain: true })).toEqual({ message: QR_CAMERA_DENIED, settings: false });
  expect(cameraRefusal({ granted: false, canAskAgain: false })).toEqual({ message: QR_CAMERA_BLOCKED, settings: true });
});

it("names the camera only on a build that has one", () => {
  expect(joinQrCardLine(true)).toMatch(/camera/);
  expect(joinQrCardLine(false)).not.toMatch(/camera/i);
});
