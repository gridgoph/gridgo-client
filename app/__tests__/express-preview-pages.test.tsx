import { fireEvent, screen } from "@testing-library/react-native";

import { PageSelectionSheet } from "@/components/express/PageSelectionSheet";
import { useExpress } from "@/store/express";
import { REPORT_FILE, seedPreview } from "@/test/expressPreviewFixtures";
import { renderScreen } from "@/test/renderScreen";

it("keeps the last print selection until Apply, even when a draft is blank or out of bounds", async () => {
  const print = seedPreview({ print: { pageRange: "1, 5, 8", colourMode: "choose", colourPages: "5, 8" } });
  const close = jest.fn();
  await renderScreen(<PageSelectionSheet file={REPORT_FILE} print={print} onClose={close} />);
  const input = screen.getByDisplayValue("1, 5, 8");
  await fireEvent.changeText(input, "1-13");
  expect(screen.getByText("Choose pages from 1 to 12.")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Apply pages" })).toBeDisabled();
  await fireEvent(input, "submitEditing");
  expect(close).not.toHaveBeenCalled();
  await fireEvent.changeText(input, "");
  expect(screen.getByRole("button", { name: "Apply pages" })).toBeDisabled();
  await fireEvent.changeText(input, "1, 5, 5");
  expect(useExpress.getState().prints[0]).toEqual(print);
  await fireEvent.press(screen.getByRole("button", { name: "Use 2 pages" }));
  expect(useExpress.getState().prints[0]).toMatchObject({ pageRange: "1, 5, 5", colourPages: "5" });
  expect(close).toHaveBeenCalledTimes(1);
});

it("rejects excluded colour pages and only sends the valid choice on Apply", async () => {
  const print = seedPreview({ print: { pageRange: "1, 5-8", colourMode: "choose", colourPages: "5" } });
  const close = jest.fn();
  await renderScreen(<PageSelectionSheet file={REPORT_FILE} print={print} colour onClose={close} />);
  const input = screen.getByDisplayValue("5");
  await fireEvent.changeText(input, "5, 12");
  expect(screen.getByText("Choose only pages included in this print.")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Apply colours" })).toBeDisabled();
  await fireEvent.changeText(input, "5, 8");
  expect(useExpress.getState().prints[0]).toEqual(print);
  await fireEvent.press(screen.getByRole("button", { name: "Apply colours" }));
  expect(close).toHaveBeenCalledTimes(1);
  expect(useExpress.getState().prints[0]).toMatchObject({ pageRange: "1, 5-8", colourPages: "5, 8" });
});
