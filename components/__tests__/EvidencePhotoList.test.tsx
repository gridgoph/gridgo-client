import { render, screen } from "@testing-library/react-native";

import { EvidencePhotoList } from "@/components/EvidencePhotoList";

it("locks retry and removal as well as picking during a pending report or refund", async () => {
  await render(
    <EvidencePhotoList
      photos={[{ key: "one", phase: "failed", fileName: "qa.png", localUri: "qa", fileId: null, progress: null, error: "Offline" }]}
      max={10}
      disabled
      onAdd={jest.fn()}
      onRemove={jest.fn()}
      onRetry={jest.fn()}
    />,
  );

  for (const name of ["Add a photo", "Send photo 1 again", "Remove photo 1"]) {
    expect(screen.getByRole("button", { name })).toBeDisabled();
  }
});
