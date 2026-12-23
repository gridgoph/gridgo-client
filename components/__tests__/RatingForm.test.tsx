import { fireEvent, screen, waitFor } from "@testing-library/react-native";

import { RatingForm } from "@/components/express/ShopRating";
import * as api from "@/lib/api";
import { renderScreen } from "@/test/renderScreen";

jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  rateOrder: jest.fn(async () => undefined),
}));

const SHOP = { name: "Lantaw Prints", home: false };

// 18CA1296, 2: tags go to GRIDGO as a list, so they are counted per shop.
it("sends the stars, the picked tags and the comment", async () => {
  const onRated = jest.fn();
  await renderScreen(<RatingForm shop={SHOP} orderId="order_1" onRated={onRated} />);
  expect(screen.getByText("LP")).toBeTruthy();
  await fireEvent.press(screen.getByRole("radio", { name: "2 stars, Not good" }));
  await fireEvent.press(screen.getByRole("checkbox", { name: "Faded print" }));
  await fireEvent.press(screen.getByRole("radio", { name: "5 stars, Great" }));
  expect(screen.queryByRole("checkbox", { name: "Faded print" })).toBeNull();
  await fireEvent.press(await screen.findByRole("checkbox", { name: "Clear print" }));
  await fireEvent.changeText(screen.getByLabelText("Comment (optional)"), "Ready before I got there.");
  await waitFor(() => expect(screen.getByLabelText("Comment (optional)").props.value).toBe("Ready before I got there."));
  await fireEvent.press(screen.getByRole("button", { name: "Send rating" }));
  await waitFor(() => expect(onRated).toHaveBeenCalled());
  expect(api.rateOrder).toHaveBeenCalledWith("order_1", {
    qualityStars: 5,
    speedStars: 5,
    valueStars: 5,
    tags: ["Clear print"],
    comment: "Ready before I got there.",
  });
});
