import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import { Platform } from "react-native";

import ApproveSampleScreen from "@/app/order/approve-sample";
import type { ApprovalProofRead } from "@/lib/api";
import { useApproval } from "@/store/approval";
import { renderScreen } from "@/test/renderScreen";

const mockBack = jest.fn();
jest.mock("expo-router", () => ({
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), back: mockBack }),
  useLocalSearchParams: () => ({ orderId: "ord_1" }),
  useFocusEffect: (effect: () => void) => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { useEffect } = require("react");
    useEffect(effect, [effect]);
  },
}));
jest.mock("@/lib/api", () => {
  const actual = jest.requireActual("@/lib/api");
  return { ...actual, getOrder: jest.fn(), getApprovalProof: jest.fn(), transitionOrder: jest.fn() };
});
jest.mock("@/lib/signatureUpload", () => ({ uploadSignature: jest.fn(async () => "file_signature") }));

// eslint-disable-next-line @typescript-eslint/no-require-imports
const api = require("@/lib/api");

const SIGNATURE = { width: 300, height: 180, strokes: [[{ x: 10, y: 100 }, { x: 200, y: 40 }]] };
const REVIEW: ApprovalProofRead = {
  requirement: { version: 1, required: true, method: "drawn" },
  approvalProofs: [],
  review: {
    snapshot: { items: [{ id: "oli_1", itemNameSnapshot: "Event banner", quantity: 1, artworkFileId: "file_art" }], artwork: [{ fileId: "file_art", originalFilename: "banner.pdf" }] },
    snapshotSha256: "review-digest",
  },
};

beforeEach(() => {
  jest.clearAllMocks();
  api.getOrder.mockResolvedValue({ id: "ord_1", state: "proof_approval", approvalProof: { requirement: REVIEW.requirement, records: [] } });
  api.getApprovalProof.mockResolvedValue(REVIEW);
  useApproval.setState({ drafts: {}, samplePhotos: {}, uploaded: {} });
});

// gridgo-client#248: a sample is approved with a signature and a photo of it.
it("shows what is approved and holds the approval until there is a photo and a signature", async () => {
  await renderScreen(<ApproveSampleScreen />);
  expect(await screen.findByText("Event banner")).toBeTruthy();
  expect(screen.getByText("banner.pdf")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Add a photo of the sample" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Sign to approve" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Approve and continue" }).props.accessibilityState.disabled).toBe(true);
  expect(screen.getByText("Add a photo and sign to continue.")).toBeTruthy();
});

it("does not ask for evidence when an old link now points at payment review", async () => {
  api.getOrder.mockResolvedValueOnce({ id: "ord_1", state: "initial_payment_review", approvalProof: { records: [] } });
  await renderScreen(<ApproveSampleScreen />);
  expect(await screen.findByText("No sample to approve")).toBeTruthy();
  expect(screen.getByRole("button", { name: "View this order" })).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Sign to approve" })).toBeNull();
  expect(api.getApprovalProof).not.toHaveBeenCalled();
  expect(api.transitionOrder).not.toHaveBeenCalled();
});

it("drops both a signature and a photo after a sample revision", async () => {
  useApproval.getState().sign("order:ord_1", "previous", SIGNATURE);
  useApproval.setState({
    samplePhotos: { "order:ord_1": { reviewed: "previous", phase: "stored", fileName: "sample.jpg", localUri: "file://sample.jpg", fileId: "file_photo", error: null } },
  });
  await renderScreen(<ApproveSampleScreen />);
  expect(await screen.findByText(/This order changed/)).toBeTruthy();
  expect(useApproval.getState().drafts).toEqual({});
  expect(useApproval.getState().samplePhotos).toEqual({});
  expect(screen.getByRole("button", { name: "Approve and continue" })).toBeDisabled();
  expect(api.transitionOrder).not.toHaveBeenCalled();
});

it("does not allow signing an absent review", async () => {
  api.getApprovalProof.mockResolvedValueOnce({ ...REVIEW, review: { snapshot: {}, snapshotSha256: "" } });
  await renderScreen(<ApproveSampleScreen />);
  expect(await screen.findByRole("button", { name: "Try again" })).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Sign to approve" })).toBeNull();
});

// Presses, so last in the file (AGENTS.md).
it("sends the signature, the photo and the review fingerprint with the decision", async () => {
  useApproval.getState().sign("order:ord_1", "review-digest", SIGNATURE);
  useApproval.setState({
    samplePhotos: { "order:ord_1": { reviewed: "review-digest", phase: "stored", fileName: "sample.jpg", localUri: "file://sample.jpg", fileId: "file_photo", error: null } },
  });
  api.transitionOrder.mockResolvedValue({ id: "ord_1", state: "approved_for_matching" });
  await renderScreen(<ApproveSampleScreen />);
  await waitFor(() =>
    expect(screen.getByRole("button", { name: "Approve and continue" }).props.accessibilityState.disabled).toBe(false),
  );

  await fireEvent.press(screen.getByRole("button", { name: "Approve and continue" }));

  await waitFor(() => expect(api.transitionOrder).toHaveBeenCalled());
  expect(api.transitionOrder).toHaveBeenCalledWith("ord_1", "approved_for_matching", {
    note: "Approved by client",
    approval: {
      accepted: true,
      method: "drawn",
      signatureFileId: "file_signature",
      samplePhotoFileId: "file_photo",
      expectedSnapshotSha256: "review-digest",
      device: expect.objectContaining({ platform: Platform.OS }),
    },
  });
  await waitFor(() => expect(mockBack).toHaveBeenCalled());
});
