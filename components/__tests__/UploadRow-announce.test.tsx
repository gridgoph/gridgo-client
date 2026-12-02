import { render, screen } from "@testing-library/react-native";
import { AccessibilityInfo } from "react-native";

import { UploadRow } from "@/components/upload/UploadRow";

/** A screen reader hears each phase of an upload once, never each percent (gridgo-api#520 app handoff). */

it("hears the phase once while the percentage climbs, then the check", async () => {
  const announce = jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockImplementation(() => undefined);
  const view = await render(<UploadRow name="thesis.pdf" progress={0.1} error={null} onRemove={jest.fn()} />);
  for (const progress of [0.35, 0.62, 0.97]) {
    await view.rerender(<UploadRow name="thesis.pdf" progress={progress} error={null} onRemove={jest.fn()} />);
  }
  expect(screen.getByText("Sending · 97%")).toBeTruthy();
  await view.rerender(<UploadRow name="thesis.pdf" progress={1} error={null} onRemove={jest.fn()} />);
  expect(announce.mock.calls.map(([words]) => words)).toEqual(["Sending file", "Checking file…"]);
  announce.mockRestore();
});

