import { fireEvent, screen, waitFor } from "@testing-library/react-native";

import RateOrderScreen from "@/app/order/rate";
import * as api from "@/lib/api";
import { refundOrder } from "@/test/refundFixtures";
import { renderScreen } from "@/test/renderScreen";

let mockBlocked = false;
const mockBack = jest.fn();
let mockOrderId: string | undefined;
jest.mock("expo-router", () => ({
  useRouter: () => ({ replace: jest.fn(), back: () => mockBack(mockBlocked), canGoBack: () => true }),
  useLocalSearchParams: () => ({ orderId: mockOrderId }),
  useFocusEffect: (effect: () => void) => jest.requireActual("react").useEffect(effect, [effect]),
}));
jest.mock("expo-router/react-navigation", () => ({
  usePreventRemove: (blocked: boolean) => {
    const { useEffect } = jest.requireActual("react");
    useEffect(() => { mockBlocked = blocked; }, [blocked]);
  },
}));
jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"), getOrder: jest.fn(), rateOrder: jest.fn(),
}));

const finished = refundOrder({ state: "completed" });
beforeEach(() => {
  jest.clearAllMocks();
  mockOrderId = finished.id;
  jest.mocked(api.getOrder).mockResolvedValue(finished);
});

async function renderRating() {
  await renderScreen(<RateOrderScreen />);
  expect(await screen.findByText(finished.title)).toBeOnTheScreen();
}

describe("review eligibility", () => {
  it("leaves a missing order link without requesting any customer data", async () => {
    mockOrderId = undefined;
    await renderScreen(<RateOrderScreen />);
    expect(screen.getByRole("button", { name: "Go to Orders" })).toBeEnabled();
    expect(api.getOrder).not.toHaveBeenCalled();
  });

  it.each([
    [{ state: "production" }, "Rating unavailable"],
    [{ rated: true }, "Already rated"],
    [{ tracker: { ratingDue: false } }, "Rating unavailable"],
  ])("does not offer a review for %p", async (patch, message) => {
    jest.mocked(api.getOrder).mockResolvedValue({ ...finished, ...patch });
    await renderScreen(<RateOrderScreen />);
    expect(await screen.findByText(message)).toBeOnTheScreen();
    expect(screen.queryByRole("radio")).toBeNull();
    expect(api.rateOrder).not.toHaveBeenCalled();
  });

  it("recovers after an offline check", async () => {
    jest.mocked(api.getOrder).mockRejectedValueOnce(new Error("offline"));
    await renderScreen(<RateOrderScreen />);
    await fireEvent.press(await screen.findByRole("button", { name: /try again/i }));
    expect(await screen.findByText(finished.title)).toBeOnTheScreen();
  });
});

describe("rating a finished order", () => {
  it("asks about quality, speed and value, and never about distance", async () => {
    // GRIDGO chose the shop and the client never saw where it was. A distance
    // question here asks somebody to rate a decision they did not make.
    await renderRating();

    expect(screen.getByText("Quality")).toBeTruthy();
    expect(screen.getByText("Speed")).toBeTruthy();
    expect(screen.getByText("Value")).toBeTruthy();
    expect(screen.queryByText("Distance")).toBeNull();
  });

  it("says what feedback does without promising the next shop", async () => {
    await renderRating();

    expect(screen.getByText("Your feedback helps GRIDGO improve future matches.")).toBeTruthy();
    expect(screen.queryByText(/decides who prints/)).toBeNull();
    expect(screen.getByText(/Other customers may see your review with your first name and last initial/)).toBeOnTheScreen();
    expect(screen.queryByText(/nobody sees who left it/)).toBeNull();
  });

  it("cannot be sent until all three are answered", async () => {
    // The platform refuses a partial rating, so offering to send one would
    // walk the client into a refusal they cannot act on.
    await renderRating();

    const send = screen.getByText("Send rating");
    expect(send).toBeTruthy();
    expect(screen.getByRole("button", { name: "Send rating" }).props.accessibilityState.disabled)
      .toBe(true);
  });

  it("says what each star would mean, not just how many there are", async () => {
    // Colour and shape alone are not a rating anyone can read back, and this
    // product does not communicate a state by shape alone.
    await renderRating();

    expect(screen.getByLabelText("Quality: 3 stars, About what I expected")).toBeTruthy();
    expect(screen.getByLabelText("Speed: 5 stars, Excellent")).toBeTruthy();

    expect(screen.getAllByRole("radio", { checked: false })).toHaveLength(15);
    expect(screen.queryByText("Not rated yet", { includeHiddenElements: true })).toBeNull();
  });

  it("says the comment is optional", async () => {
    // A required box turns a five-tap answer into a writing task, and what
    // comes back is "ok" from everyone who wanted to be finished.
    await renderRating();

    expect(screen.getByLabelText("Comment (optional)")).toBeTruthy();
  });
});

describe("the send bar", () => {
  it("keeps the send button in a pinned bar and says what is still missing", async () => {
    // The sheet this used to be sized itself to its content, and the third
    // question and the button fell off a phone with no way to scroll them
    // back. The bar is drawn beside the scroll, not inside it.
    await renderRating();

    expect(screen.getByTestId("rate-footer")).toBeTruthy();
    expect(screen.getByText("0 of 3 · Rate quality next")).toBeTruthy();
  });
});

it("discards a typed draft only after confirming and releasing Back", async () => {
  await renderRating();
  await fireEvent.changeText(screen.getByLabelText("Comment (optional)"), "First draft");
  expect(mockBlocked).toBe(true);
  await fireEvent.press(screen.getByRole("button", { name: "Not now" }));
  await fireEvent.press(screen.getByRole("button", { name: "Discard" }));
  expect(mockBack).toHaveBeenCalledWith(false);
  expect(api.rateOrder).not.toHaveBeenCalled();
});

it("sends three independent scores with the note, then returns without a discard prompt", async () => {
  await renderRating();
  for (const name of [/^Quality: 5 stars/, /^Speed: 4 stars/, /^Value: 3 stars/]) {
    await fireEvent.press(screen.getByRole("radio", { name }));
  }
  expect(screen.getAllByRole("radio", { checked: true })).toHaveLength(3);
  await fireEvent.changeText(screen.getByLabelText("Comment (optional)"), "  Just in time.  ");
  expect(mockBlocked).toBe(true);
  await fireEvent.press(screen.getByRole("button", { name: "Send rating" }));
  await waitFor(() => expect(mockBack).toHaveBeenCalledWith(false));
  expect(api.rateOrder).toHaveBeenCalledTimes(1);
  expect(api.rateOrder).toHaveBeenCalledWith(finished.id, {
    qualityStars: 5, speedStars: 4, valueStars: 3, comment: "Just in time.",
  });
  expect(screen.queryByText("Discard your review?")).toBeNull();
});
