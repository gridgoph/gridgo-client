import { act, fireEvent, screen } from "@testing-library/react-native";
import { useRouter } from "expo-router";

import JoinOrgScreen from "@/app/my-orgs/join";
import { QR_NOT_MEMBER } from "@/lib/qrCamera";
import { cameraMock } from "@/test/cameraMock";
import { renderScreen } from "@/test/renderScreen";

jest.mock("expo-router", () => {
  const router = { push: jest.fn() };
  return { useRouter: () => router };
});
jest.mock("expo-camera", () => jest.requireActual("@/test/cameraMock").expoCameraModule());

it("refuses a QR that is not a GRIDGO member QR, plainly, and goes nowhere", async () => {
  await renderScreen(<JoinOrgScreen />);
  fireEvent.press(screen.getByText("Scan the QR"));
  await screen.findByText("Point the camera at your org’s QR");
  await act(async () => cameraMock.scanner!.onBarcodeScanned!({ data: "https://example.com/menu" }));
  expect(await screen.findByText(QR_NOT_MEMBER)).toBeTruthy();
  expect(useRouter().push).not.toHaveBeenCalled();
});
