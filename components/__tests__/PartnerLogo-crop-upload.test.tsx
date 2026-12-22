import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import { Image } from "react-native";

import { PartnerLogo } from "@/components/organization/PartnerLogo";
import * as api from "@/lib/api";
import * as nativeModules from "@/lib/nativeModules";
import * as partnerLogo from "@/lib/partnerLogo";
import { pickImage } from "@/lib/pickImage";
import { invalidatePrivateFiles } from "@/lib/privateFileScope";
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

it("crops a large non-square photo, streams the square result and submits with partner version", async () => {
  officerApi.submitPartnerLogo.mockResolvedValue({ logoReview: pending, logoFileId: null, version: 6 });
  await renderScreen(<PartnerLogo partnership={partner} />);

  await fireEvent.press(screen.getByText("Upload logo"));
  await screen.findByText("Submit for review");

  await fireEvent.press(screen.getByText("Submit for review"));
  await waitFor(() => expect(officerApi.getPartnership).toHaveBeenCalled());

  expect(partnerLogo.exportCroppedLogo).toHaveBeenCalledWith(
    expect.objectContaining({ width: 5000, height: 3200 }),
    { originX: 900, originY: 0, width: 3200, height: 3200 },
    { untouched: true },
  );
  expect(api.uploadFile).toHaveBeenCalledWith(croppedAsset, "organization_logo");
  expect(officerApi.submitPartnerLogo).toHaveBeenCalledWith("new", 5);
});

it("does not submit a crop against a newer review after a live refresh", async () => {
  const view = await renderScreen(<PartnerLogo partnership={partner} />);
  await fireEvent.press(screen.getByText("Upload logo"));
  await screen.findByText("Submit for review");
  await view.rerender(<PartnerLogo partnership={{ ...partner, version: 6 }} />);
  await fireEvent.press(screen.getByText("Submit for review"));
  expect(await screen.findByText(/partnership changed/)).toBeTruthy();
  expect(api.uploadFile).not.toHaveBeenCalled();
  expect(officerApi.submitPartnerLogo).not.toHaveBeenCalled();
});

it("drops the exported file if the same officer signs in again", async () => {
  const revoke = jest.fn();
  jest.mocked(partnerLogo.exportCroppedLogo).mockImplementationOnce(async () => {
    invalidatePrivateFiles();
    return { asset: croppedAsset, width: 1024, height: 1024, revoke };
  });
  await renderScreen(<PartnerLogo partnership={partner} />);
  await fireEvent.press(screen.getByText("Upload logo"));
  await fireEvent.press(await screen.findByText("Submit for review"));
  expect(revoke).toHaveBeenCalledTimes(1);
  expect(api.uploadFile).not.toHaveBeenCalled();
  expect(officerApi.submitPartnerLogo).not.toHaveBeenCalled();
});

it("keeps the crop after a transfer failure and lets the officer retry it", async () => {
  jest.mocked(api.uploadFile).mockImplementationOnce(() => ({
    cancel: jest.fn(),
    done: Promise.reject(new Error("offline")),
  }));
  officerApi.submitPartnerLogo.mockResolvedValue({ logoReview: pending, logoFileId: null, version: 6 });
  await renderScreen(<PartnerLogo partnership={partner} />);
  await fireEvent.press(screen.getByText("Upload logo"));
  await fireEvent.press(await screen.findByLabelText("Zoom in"));
  await fireEvent.press(screen.getByText("Submit for review"));
  expect(await screen.findByText(/Could not submit/)).toBeTruthy();
  expect(screen.getByText("1.25×")).toBeTruthy();
  expect(officerApi.submitPartnerLogo).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByText("Submit for review"));
  expect(officerApi.submitPartnerLogo).toHaveBeenCalledTimes(1);
  expect(officerApi.submitPartnerLogo).toHaveBeenCalledWith("new", 5);
});
