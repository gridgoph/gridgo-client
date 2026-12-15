import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import { Image } from "react-native";

import { PartnerLogo } from "@/components/organization/PartnerLogo";
import * as api from "@/lib/api";
import { pickImage } from "@/lib/pickImage";
import { PARTNERSHIP } from "@/test/organizationMembers";
import { officerApi, renderScreen, signInOfficer } from "@/test/organizationScreens";

jest.mock("@/lib/organizationMembersApi");
jest.mock("@/lib/pickImage");

const partner = { ...PARTNERSHIP, version: 5, logoReview: null, logoFileId: null };
const asset = { uri: "file:///square.png", name: "square.png", size: 1024 };
const pending = { status: "pending" as const, fileId: "new", submittedAt: "2026-12-14T00:00:00Z" };

beforeEach(() => {
  signInOfficer();
  jest.mocked(pickImage).mockResolvedValue({ asset });
  jest.spyOn(Image, "getSize").mockImplementation((_uri, success) => success(512, 512));
  jest.spyOn(api, "uploadFile").mockReturnValue({ cancel: jest.fn(), done: Promise.resolve({ fileId: "new" } as api.StoredFile) });
});
afterEach(() => jest.restoreAllMocks());

it("does not offer uploads without versioned review support", async () => {
  await renderScreen(<PartnerLogo partnership={PARTNERSHIP} />);
  expect(screen.queryByText("Upload logo")).toBeNull();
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

it("streams a square image and submits the file with the displayed partner version", async () => {
  officerApi.submitPartnerLogo.mockResolvedValue({ logoReview: pending, logoFileId: null, version: 6 });
  await renderScreen(<PartnerLogo partnership={partner} />);
  await fireEvent.press(screen.getByText("Upload logo"));
  await waitFor(() => expect(officerApi.getPartnership).toHaveBeenCalled());
  expect(api.uploadFile).toHaveBeenCalledWith(asset, "organization_logo");
  expect(officerApi.submitPartnerLogo).toHaveBeenCalledWith("new", 5);
});

it("re-reads a stale review without resubmitting over the decision", async () => {
  officerApi.submitPartnerLogo.mockRejectedValue(new api.ApiError(409, { error: "organization_partner_stale" }));
  await renderScreen(<PartnerLogo partnership={partner} />);
  await fireEvent.press(screen.getByText("Upload logo"));
  expect(await screen.findByText(/partnership changed/)).toBeTruthy();
  expect(officerApi.getPartnership).toHaveBeenCalledTimes(1);
  expect(officerApi.submitPartnerLogo).toHaveBeenCalledTimes(1);
});

it.each([[1000, 512], [256, 256], [5000, 5000]])("rejects %i by %i before upload", async (width, height) => {
  jest.spyOn(Image, "getSize").mockImplementation((_uri, success) => success(width, height));
  await renderScreen(<PartnerLogo partnership={partner} />);
  await fireEvent.press(screen.getByText("Upload logo"));
  expect(await screen.findByText(/Choose a square/)).toBeTruthy();
  expect(api.uploadFile).not.toHaveBeenCalled();
});

it("renders a published logo through its signed URL", async () => {
  const url = "https://example.invalid/signed";
  jest.spyOn(api, "getFileDownloadUrl").mockResolvedValue({
    fileId: "published", url, expiresAt: "2027-01-01T00:00:00Z", expiresInSeconds: 300,
  });
  await renderScreen(<PartnerLogo partnership={{ ...partner, logoFileId: "published", logoReview: pending }} />);
  expect(await screen.findByText(/approved logo stays visible/)).toBeTruthy();
  const image = await screen.findByTestId("organization-logo", { includeHiddenElements: true });
  expect(image.props.source).toEqual({ uri: url });
});
