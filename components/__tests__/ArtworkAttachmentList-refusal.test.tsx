import { fireEvent, render, screen } from "@testing-library/react-native";

import { ArtworkAttachmentList } from "@/components/ArtworkAttachmentList";
import type { PendingUpload } from "@/store/artworkAttachments";

/** A basket item's refused file: the reason on its row, and another file right beside it. */

const refused: PendingUpload = {
  key: "upload-1",
  phase: "failed",
  fileName: "banner.pdf",
  progress: null,
  error: "This file is 230 MB. The limit for this upload is 200 MB. Flatten the layers or export at a lower resolution, then choose it again.",
  fileId: null,
  refusal: "size",
};

// One press per file (AGENTS.md).
it("puts the size refusal on the file's row with Choose another file beside it", async () => {
  const swap = jest.fn();
  const retry = jest.fn();
  await render(
    <ArtworkAttachmentList
      entries={[]}
      uploads={[refused]}
      files={{}}
      linkChecks={{}}
      takesFiles
      formats={[]}
      wordNote={null}
      ordered
      saving={false}
      saveError={null}
      notice={null}
      onPick={jest.fn()}
      onRemove={jest.fn()}
      onMove={jest.fn()}
      onRelabel={jest.fn()}
      onRecheck={jest.fn()}
      onRetryUpload={retry}
      onDismissUpload={jest.fn()}
      onSwapUpload={swap}
    />,
  );
  expect(screen.getByText(/^This file is 230 MB\. The limit for this upload is 200 MB\./)).toBeTruthy();
  expect(screen.queryByText("Try again")).toBeNull();
  fireEvent.press(screen.getByLabelText("Choose another file instead of banner.pdf"));
  expect(swap).toHaveBeenCalledWith("upload-1");
  expect(retry).not.toHaveBeenCalled();
});
