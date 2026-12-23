import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import { useRouter } from "expo-router";

import JoinOrgScreen from "@/app/my-orgs/join";
import { cameraMock } from "@/test/cameraMock";
import { JOIN_TOKEN } from "@/test/membershipFixtures";
import { renderScreen } from "@/test/renderScreen";

jest.mock("expo-router", () => {
  const router = { push: jest.fn() };
  return { useRouter: () => router };
});
jest.mock("expo-camera", () => jest.requireActual("@/test/cameraMock").expoCameraModule());

it("scans the org's QR with the camera and opens its invite as a QR join", async () => {
  await renderScreen(<JoinOrgScreen />);
  fireEvent.press(screen.getByText("Scan the QR"));
  expect(await screen.findByText("Point the camera at your org’s QR")).toBeTruthy();
  await act(async () => cameraMock.scanner!.onBarcodeScanned!({ data: `https://gridgo.ph/join/${JOIN_TOKEN}` }));
  expect(useRouter().push).toHaveBeenCalledWith({ pathname: "/join/[token]", params: { token: JOIN_TOKEN, source: "qr" } });
  // The scanner reads one code; a second report of it is not a second join.
  await act(async () => cameraMock.scanner?.onBarcodeScanned?.({ data: `https://gridgo.ph/join/${JOIN_TOKEN}` }));
  expect(useRouter().push).toHaveBeenCalledTimes(1);
  await waitFor(() => expect(screen.queryByText("Point the camera at your org’s QR")).toBeNull());
});
