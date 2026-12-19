import { fireEvent, render, screen } from "@testing-library/react-native";

import { PreviewNotPrepared } from "@/components/express/ColourPages";

// One press: this file holds one interacting test.
it("says the pages could not be prepared and offers a Try again that asks again", async () => {
  const onRetry = jest.fn();
  await render(<PreviewNotPrepared onRetry={onRetry} />);

  expect(screen.getByText("GRIDGO could not prepare these pages. Try again, or save the file again as a PDF and add that.")).toBeTruthy();
  expect(screen.queryByText(/Checking colour/)).toBeNull();
  fireEvent.press(screen.getByRole("button", { name: "Try preparing the pages again" }));
  expect(onRetry).toHaveBeenCalledTimes(1);
});
