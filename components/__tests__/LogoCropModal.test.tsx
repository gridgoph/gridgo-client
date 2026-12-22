import { fireEvent, screen } from "@testing-library/react-native";

import { LogoCropModal } from "@/components/organization/LogoCropModal";
import type { LogoCandidate } from "@/lib/partnerLogo";
import { renderScreen } from "@/test/organizationScreens";

const wideCandidate: LogoCandidate = {
  asset: { uri: "file:///wide.jpg", name: "wide.jpg", mimeType: "image/jpeg", size: 4_000_000 },
  width: 4000,
  height: 3000,
};

const exact512Candidate: LogoCandidate = {
  asset: { uri: "file:///exact.png", name: "exact.png", mimeType: "image/png", size: 120_000 },
  width: 512,
  height: 512,
};

it("confirms the centered square crop rect for a wide photo", async () => {
  const onConfirm = jest.fn();
  await renderScreen(
    <LogoCropModal
      candidate={wideCandidate}
      saving={false}
      error=""
      onCancel={jest.fn()}
      onChooseAnother={jest.fn()}
      onConfirm={onConfirm}
    />,
  );

  expect(screen.getByText("Crop logo")).toBeTruthy();
  expect(screen.getByTestId("logo-crop-zoom").props.children).toBe("1.0×");
  await fireEvent.press(screen.getByText("Submit for review"));
  expect(onConfirm).toHaveBeenCalledWith(
    { originX: 500, originY: 0, width: 3000, height: 3000 },
    true,
  );
});

it("disables zoom controls when the picked image is already 512 × 512", async () => {
  await renderScreen(
    <LogoCropModal
      candidate={exact512Candidate}
      saving={false}
      error=""
      onCancel={jest.fn()}
      onChooseAnother={jest.fn()}
      onConfirm={jest.fn()}
    />,
  );

  expect(screen.getByText("This image already fits the square.")).toBeTruthy();
  expect(screen.getByLabelText("Zoom in").props.accessibilityState?.disabled).toBe(true);
  expect(screen.getByLabelText("Zoom out").props.accessibilityState?.disabled).toBe(true);
});

// Multi-press test goes last in file (RNTL 14 + React 19 press budget).
it("zooms in and confirms the tighter square crop rect", async () => {
  const onConfirm = jest.fn();
  await renderScreen(
    <LogoCropModal
      candidate={wideCandidate}
      saving={false}
      error=""
      onCancel={jest.fn()}
      onChooseAnother={jest.fn()}
      onConfirm={onConfirm}
    />,
  );

  await fireEvent.press(screen.getByLabelText("Zoom in"));
  expect(await screen.findByText("1.25×")).toBeTruthy();

  await fireEvent.press(screen.getByText("Submit for review"));
  expect(onConfirm).toHaveBeenCalledWith(
    { originX: 800, originY: 300, width: 2400, height: 2400 },
    false,
  );
});
