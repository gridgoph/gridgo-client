import { fireEvent, screen } from "@testing-library/react-native";
import { Image } from "react-native";

import { PartnerLogo } from "@/components/organization/PartnerLogo";
import * as api from "@/lib/api";
import * as nativeModules from "@/lib/nativeModules";
import { LOGO_NOT_IMAGE, LOGO_TOO_SMALL } from "@/lib/partnerLogo";
import { pickImage } from "@/lib/pickImage";
import { PARTNERSHIP } from "@/test/organizationMembers";
import { renderScreen, signInOfficer } from "@/test/organizationScreens";

jest.mock("@/lib/organizationMembersApi");
jest.mock("@/lib/pickImage");

const partner = { ...PARTNERSHIP, version: 5, logoReview: null, logoFileId: null };
const widePhoto = { uri: "file:///camera.jpg", name: "IMG_001.jpg", mimeType: "image/jpeg", size: 8 * 1024 * 1024 };
const pending = { status: "pending" as const, fileId: "new", submittedAt: "2026-12-14T00:00:00Z" };

beforeEach(() => {
  signInOfficer();
  jest.spyOn(nativeModules, "getImagePickerNative").mockReturnValue(null);
  jest.mocked(pickImage).mockResolvedValue({ asset: widePhoto });
  jest.spyOn(Image, "getSize").mockImplementation((_uri, success) => success(4000, 3000));
  jest.spyOn(api, "uploadFile").mockReturnValue({ cancel: jest.fn(), done: Promise.resolve({ fileId: "new" } as api.StoredFile) });
});
afterEach(() => jest.restoreAllMocks());

it("does not offer uploads without versioned review support", async () => {
  await renderScreen(<PartnerLogo partnership={PARTNERSHIP} />);
  expect(screen.queryByText("Upload logo")).toBeNull();
});

it("explains that any photo at least 512 px per side can be cropped", async () => {
  await renderScreen(<PartnerLogo partnership={partner} />);
  expect(screen.getByText(/crop it to a square before upload/i)).toBeTruthy();
  expect(screen.queryByText(/Choose a square/)).toBeNull();
});

it("shows the reason for a rejection and reads only the approved image", async () => {
  const read = jest.spyOn(api, "getFileDownloadUrl").mockRejectedValue(new Error());
  await renderScreen(<PartnerLogo partnership={{ ...partner, logoFileId: "published",
    logoReview: { ...pending, status: "rejected", reason: "Use a clearer image." } }} />);
  expect(screen.getByText("Use a clearer image.")).toBeTruthy();
  expect(screen.getByText("SAM", { includeHiddenElements: true })).toBeTruthy();
  expect(read).toHaveBeenCalledTimes(1);
  expect(read).toHaveBeenCalledWith("published");
});

it("renders a published logo through its signed URL", async () => {
  const url = "https://example.invalid/signed";
  jest.spyOn(api, "getFileDownloadUrl").mockResolvedValue({
    fileId: "published", url, expiresAt: "2027-01-01T00:00:00Z", expiresInSeconds: 300,
  });
  await renderScreen(<PartnerLogo partnership={{ ...partner, logoFileId: "published", logoReview: pending }} />);
  expect(await screen.findByText(/approved logo stays visible/)).toBeTruthy();
  expect(screen.getByText("A new upload replaces this submission.")).toBeTruthy();
  expect(screen.queryByText(/crop it to a square/i)).toBeNull();
  const image = await screen.findByTestId("organization-logo", { includeHiddenElements: true });
  expect(image.props.source).toEqual({ uri: url });
});

it.each([[256, 256], [1000, 400], [400, 1200]])("refuses too-small %i by %i with a plain message", async (width, height) => {
  jest.spyOn(Image, "getSize").mockImplementation((_uri, success) => success(width, height));
  await renderScreen(<PartnerLogo partnership={partner} />);
  await fireEvent.press(screen.getByText("Upload logo"));
  expect(await screen.findByText(LOGO_TOO_SMALL)).toBeTruthy();
  expect(screen.queryByText("Crop logo")).toBeNull();
  expect(api.uploadFile).not.toHaveBeenCalled();
});

it("refuses a non-image file before opening the cropper", async () => {
  jest.mocked(pickImage).mockResolvedValue({
    asset: { uri: "file:///logo.pdf", name: "logo.pdf", mimeType: "application/pdf", size: 50_000 },
  });
  await renderScreen(<PartnerLogo partnership={partner} />);
  await fireEvent.press(screen.getByText("Upload logo"));
  expect(await screen.findByText(LOGO_NOT_IMAGE)).toBeTruthy();
  expect(screen.queryByText("Crop logo")).toBeNull();
  expect(api.uploadFile).not.toHaveBeenCalled();
});

it("opens the square crop step for a large non-square phone photo", async () => {
  jest.spyOn(Image, "getSize").mockImplementation((_uri, success) => success(5000, 3200));
  await renderScreen(<PartnerLogo partnership={partner} />);
  await fireEvent.press(screen.getByText("Upload logo"));
  expect(await screen.findByText("Crop logo")).toBeTruthy();
  expect(screen.getByText("Submit for review")).toBeTruthy();
  expect(api.uploadFile).not.toHaveBeenCalled();
});

it("keeps the positioned crop when the replacement picker is cancelled or refused", async () => {
  await renderScreen(<PartnerLogo partnership={partner} />);
  await fireEvent.press(screen.getByText("Upload logo"));
  await fireEvent.press(await screen.findByLabelText("Zoom in"));
  jest.mocked(pickImage).mockResolvedValueOnce(null).mockResolvedValueOnce({ error: LOGO_NOT_IMAGE });
  await fireEvent.press(screen.getByText("Choose another"));
  expect(screen.getByText("1.25×")).toBeTruthy();
  await fireEvent.press(screen.getByText("Choose another"));
  expect(await screen.findByText(LOGO_NOT_IMAGE)).toBeTruthy();
  expect(screen.getByText("1.25×")).toBeTruthy();
  expect(api.uploadFile).not.toHaveBeenCalled();
});
