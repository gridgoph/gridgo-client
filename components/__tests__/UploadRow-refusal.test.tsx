import { fireEvent, screen } from "@testing-library/react-native";

import { UploadRow } from "@/components/upload/UploadRow";
import { renderScreen } from "@/test/renderScreen";

/**
 * A file refused for its size says both numbers on its own row and offers
 * another file beside them — never Try again, which would meet the same
 * limit.
 */

// One press per file of tests in this setup: this one goes last.
it("offers another file, not Try again, beside a size refusal", async () => {
  const replace = jest.fn();
  await renderScreen(
    <UploadRow
      name="thesis.pdf"
      progress={null}
      error="This file is 70 MB. The limit for this upload is 64 MB."
      onReplace={replace}
      onRemove={jest.fn()}
    />,
  );
  expect(screen.getByText("This file is 70 MB. The limit for this upload is 64 MB.")).toBeTruthy();
  expect(screen.queryByText("Try again")).toBeNull();
  fireEvent.press(screen.getByLabelText("Choose another file instead of thesis.pdf"));
  expect(replace).toHaveBeenCalledTimes(1);
});
