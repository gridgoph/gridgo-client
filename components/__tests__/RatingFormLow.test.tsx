import { fireEvent, screen } from "@testing-library/react-native";

import { RatingForm } from "@/components/express/ShopRating";
import { renderScreen } from "@/test/renderScreen";

// 18CA1296, 3: 1–3 stars ask what went wrong and point at a problem report.
it("offers what went wrong and the problem report at two stars", async () => {
  const onReportProblem = jest.fn();
  await renderScreen(
    <RatingForm shop={{ name: "Lantaw Prints", home: false }} orderId="order_1" onRated={jest.fn()} onReportProblem={onReportProblem} onSkip={jest.fn()} />,
  );
  await fireEvent.press(screen.getByRole("radio", { name: "2 stars, Not good" }));
  expect(await screen.findByText("WHAT WENT WRONG?")).toBeTruthy();
  for (const tag of ["Faded print", "Wrong settings", "Slow to accept", "Not ready on time", "Rude", "Hard to find"]) {
    expect(screen.getByRole("checkbox", { name: tag })).toBeTruthy();
  }
  expect(screen.queryByRole("checkbox", { name: "Clear print" })).toBeNull();
  expect(screen.getByText("Reprints and refunds need a separate report.")).toBeOnTheScreen();
  await fireEvent.press(screen.getByRole("button", { name: "Report a problem" }));
  expect(onReportProblem).toHaveBeenCalledTimes(1);
  expect(screen.getByLabelText("Comment (optional)")).toHaveProp("multiline", true);
  expect(screen.getByRole("button", { name: "Not now" })).toBeTruthy();
});
