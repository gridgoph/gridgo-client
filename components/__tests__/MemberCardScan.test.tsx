import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";

import { MemberCardScan } from "@/components/organization/MemberCardScan";
import { ApiError } from "@/lib/api";
import { scanMemberCard } from "@/lib/membershipsApi";
import { monthlyEntry } from "@/test/monthlyMembership";

let mockScan: (data: string) => void;
const mockPermission = jest.fn();
jest.mock("expo-router", () => {
  const { useEffect } = jest.requireActual("react");
  return { useFocusEffect: (effect: () => void) => useEffect(effect, [effect]) };
});
jest.mock("@/lib/nativeModules", () => ({
  ...jest.requireActual("@/lib/nativeModules"),
  getCameraNative: () => ({ Camera: { requestCameraPermissionsAsync: mockPermission } }),
}));
jest.mock("@/components/QrCameraScanner", () => ({
  QrCameraScanner: ({ onScanned }: { onScanned: (data: string) => void }) => {
    mockScan = onScanned;
    return null;
  },
}));
jest.mock("@/lib/membershipsApi");

const token = "q".repeat(43);
beforeEach(() => {
  jest.clearAllMocks();
  mockPermission.mockResolvedValue({ granted: true });
  mockScan = jest.fn();
});

async function openCamera() {
  const initial = mockScan;
  await render(<MemberCardScan />);
  await fireEvent.press(screen.getByText("Scan member card"));
  await waitFor(() => expect(mockScan).not.toBe(initial));
}

it("shows the current server answer after one scan", async () => {
  jest.mocked(scanMemberCard).mockResolvedValue({ card: { ...monthlyEntry, name: "Test Member", membershipId: "member-id" } });
  await openCamera();
  await act(async () => { mockScan(token); });
  expect(await screen.findByText("Test Member")).toBeTruthy();
  expect(screen.getByText("Member ID member-id")).toBeTruthy();
  expect(scanMemberCard).toHaveBeenCalledWith(token);
});

it("does not forward another kind of QR", async () => {
  await openCamera();
  await act(async () => { mockScan("https://example.invalid/join/test"); });
  expect(await screen.findByText(/invalid or expired/)).toBeTruthy();
  expect(scanMemberCard).not.toHaveBeenCalled();
});

it("asks for a fresh code if verification fails", async () => {
  jest.mocked(scanMemberCard).mockRejectedValue(new ApiError(404, { error: "member_card_invalid" }));
  await openCamera();
  await act(async () => { mockScan(token); });
  expect(await screen.findByText(/fresh card/)).toBeTruthy();
});

it("explains denied camera permission without attempting a scan", async () => {
  mockPermission.mockResolvedValue({ granted: false });
  await render(<MemberCardScan />);
  await fireEvent.press(screen.getByText("Scan member card"));
  expect(await screen.findByText(/Allow camera access/)).toBeTruthy();
  expect(scanMemberCard).not.toHaveBeenCalled();
});
