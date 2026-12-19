import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import { Image } from "react-native";

import { PartnerLogo } from "@/components/organization/PartnerLogo";
import * as api from "@/lib/api";
import * as nativeModules from "@/lib/nativeModules";
import * as partnerLogo from "@/lib/partnerLogo";
import { pickImage } from "@/lib/pickImage";
import { PARTNERSHIP } from "@/test/organizationMembers";
import { officerApi, renderScreen, signInOfficer } from "@/test/organizationScreens";

jest.mock("@/lib/organizationMembersApi");
jest.mock("@/lib/pickImage");

const partner = { ...PARTNERSHIP, version: 5, logoReview: null, logoFileId: null };
const widePhoto = { uri: "file:///camera.jpg", name: "IMG_9001.jpg", mimeType: "image/jpeg", size: 9 * 1024 * 1024 };
const croppedAsset = { uri: "file:///cache/cropped.jpg", name: "IMG_9001.jpg", mimeType: "image/jpeg", size: 320_000 };
const pending = { status: "pending" as const, fileId: "new", submittedAt: "2026-12-14T00:00:00Z" };

beforeEach(() => {
  signInOfficer();
  jest.spyOn(nativeModules, "getImagePickerNative").mockReturnValue(null);
  jest.mocked(pickImage).mockResolvedValue({ asset: widePhoto });
  jest.spyOn(Image, "getSize").mockImplementation((_uri, success) => success(5000, 3200));
  jest.spyOn(partnerLogo, "exportCroppedLogo").mockResolvedValue({
    asset: croppedAsset,
    width: 1024,
    height: 1024,
  });
  jest.spyOn(api, "uploadFile").mockReturnValue({ cancel: jest.fn(), done: Promise.resolve({ fileId: "new" } as api.StoredFile) });
});
afterEach(() => jest.restoreAllMocks());

// Dedicated file because picking + confirming crop exercises two presses (RNTL 14 + React 19).
it("crops a large non-square photo, streams the square result and submits with partner version", async () => {
  officerApi.submitPartnerLogo.mockResolvedValue({ logoReview: pending, logoFileId: null, version: 6 });
  await renderScreen(<PartnerLogo partnership={partner} />);

  await fireEvent.press(screen.getByText("Upload logo"));
  await screen.findByText("Use logo");

  await fireEvent.press(screen.getByText("Use logo"));
  await waitFor(() => expect(officerApi.getPartnership).toHaveBeenCalled());

  expect(partnerLogo.exportCroppedLogo).toHaveBeenCalledWith(
    expect.objectContaining({ width: 5000, height: 3200 }),
    { originX: 900, originY: 0, width: 3200, height: 3200 },
    { untouched: true },
  );
  expect(api.uploadFile).toHaveBeenCalledWith(croppedAsset, "organization_logo");
  expect(officerApi.submitPartnerLogo).toHaveBeenCalledWith("new", 5);
});
