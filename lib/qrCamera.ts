/**
 * Scanning an org's QR with the camera on Join an org. The camera is one of
 * three ways in (camera, picture, link), so a refusal always points at the
 * other two rather than leaving the person at a dead end.
 */

export type CameraPermission = { granted: boolean; canAskAgain: boolean };

export type CameraRefusal = { message: string; settings: boolean };

export const QR_CAMERA_DENIED =
  "GRIDGO can’t use the camera. Choose a picture of the QR, or paste the invite link below.";

export const QR_CAMERA_BLOCKED =
  "Camera access is off for GRIDGO. Turn it on in Settings, or choose a picture of the QR or paste the invite link below.";

export const QR_CAMERA_FAILED =
  "The camera did not open. Choose a picture of the QR, or paste the invite link below.";

export const QR_NOT_MEMBER = "That QR is not a GRIDGO member QR. Ask your officer for the one in Members.";

/** Null when the camera may open. */
export function cameraRefusal(permission: CameraPermission): CameraRefusal | null {
  if (permission.granted) return null;
  return permission.canAskAgain
    ? { message: QR_CAMERA_DENIED, settings: false }
    : { message: QR_CAMERA_BLOCKED, settings: true };
}

/** The card's one line, which names the camera only on a build that has one. */
export function joinQrCardLine(hasCamera: boolean): string {
  return hasCamera
    ? "Scan it with the camera here, or choose a picture of it. It opens the invite."
    : "Choose a picture of the QR, or paste the invite link below. It opens the invite.";
}
