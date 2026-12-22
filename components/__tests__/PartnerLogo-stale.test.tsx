import { fireEvent, screen } from "@testing-library/react-native";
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
const squarePhoto = { uri: "file:///square.png", name: "square.png", mimeType: "image/png", size: 2048 };
const croppedAsset = { uri: "file:///cache/square.png", name: "square.png", mimeType: "image/png", size: 150_000 };

beforeEach(() => {
  signInOfficer();
  jest.spyOn(nativeModules, "getImagePickerNative").mockReturnValue(null);
  jest.mocked(pickImage).mockResolvedValue({ asset: squarePhoto });
  jest.spyOn(Image, "getSize").mockImplementation((_uri, success) => success(1024, 1024));
  jest.spyOn(partnerLogo, "exportCroppedLogo").mockResolvedValue({
    asset: croppedAsset,
    width: 1024,
    height: 1024,
  });
  jest.spyOn(api, "uploadFile").mockReturnValue({ cancel: jest.fn(), done: Promise.resolve({ fileId: "new" } as api.StoredFile) });
});
afterEach(() => jest.restoreAllMocks());

// Dedicated file because picking + confirming crop exercises two presses (RNTL 14 + React 19).
it("re-reads a stale review without resubmitting over the decision", async () => {
  officerApi.submitPartnerLogo.mockRejectedValue(new api.ApiError(409, { error: "organization_partner_stale" }));
  await renderScreen(<PartnerLogo partnership={partner} />);

  await fireEvent.press(screen.getByText("Upload logo"));
  await screen.findByText("Submit for review");

  await fireEvent.press(screen.getByText("Submit for review"));
  expect(await screen.findByText(/partnership changed/)).toBeTruthy();
  expect(officerApi.getPartnership).toHaveBeenCalledTimes(1);
  expect(officerApi.submitPartnerLogo).toHaveBeenCalledTimes(1);
});
