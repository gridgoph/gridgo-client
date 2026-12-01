import { fireEvent, screen } from "@testing-library/react-native";

import { UploadRow } from "@/components/upload/UploadRow";
import { renderScreen } from "@/test/renderScreen";

/** The three honest states of a file on its way, and Try again with the same file. */

it("says the percentage while sending", async () => {
  await renderScreen(<UploadRow name="flyer.pdf" progress={0.42} error={null} onRemove={jest.fn()} />);
  expect(screen.getByText("Sending · 42%")).toBeTruthy();
  expect(screen.getByLabelText("Stop sending flyer.pdf")).toBeTruthy();
});

it("says GRIDGO is checking once every byte is out, never 100%", async () => {
  await renderScreen(<UploadRow name="flyer.pdf" progress={1} error={null} onRemove={jest.fn()} />);
  expect(screen.getByText("Checking file…")).toBeTruthy();
  expect(screen.queryByText(/100/)).toBeNull();
  expect(screen.getByLabelText("Checking file")).toBeTruthy();
});

// One press per file of tests in this setup: this one goes last.
it("keeps a failed file and sends it again from Try again", async () => {
  const retry = jest.fn();
  await renderScreen(
    <UploadRow name="flyer.pdf" progress={null} error="GRIDGO took too long to answer. Your file is kept — try again." onRetry={retry} onRemove={jest.fn()} />,
  );
  expect(screen.getByText("Not sent — GRIDGO took too long to answer. Your file is kept — try again.")).toBeTruthy();
  fireEvent.press(screen.getByLabelText("Try sending flyer.pdf again"));
  expect(retry).toHaveBeenCalledTimes(1);
});
