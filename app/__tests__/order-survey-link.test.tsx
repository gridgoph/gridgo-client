import { act, fireEvent, screen } from "@testing-library/react-native";

import OrderSurveyScreen from "@/app/order/survey";
import * as api from "@/lib/api";
import { useSurvey } from "@/store/survey";
import { renderScreen } from "@/test/renderScreen";
import { survey, surveyOrder } from "@/test/surveyFixtures";

const mockBack = jest.fn();
let mockOrderId: string | undefined;
jest.mock("expo-router", () => ({
  useRouter: () => ({ canGoBack: () => true, back: mockBack }),
  useLocalSearchParams: () => ({ orderId: mockOrderId, from: "order" }),
  useFocusEffect: (effect: () => void) => {
    const { useEffect } = jest.requireActual("react");
    useEffect(effect, [effect]);
  },
}));

beforeEach(() => {
  mockOrderId = "ord_survey_1";
  useSurvey.getState().reset();
  jest.spyOn(api, "getOrder").mockResolvedValue(surveyOrder());
  jest.spyOn(api, "getOrderSurvey").mockResolvedValue({ serverTime: new Date().toISOString(), survey: survey() });
});

afterEach(() => jest.restoreAllMocks());

it("offers Orders immediately when a link has no order", async () => {
  mockOrderId = undefined;
  await renderScreen(<OrderSurveyScreen />);
  expect(screen.getByRole("button", { name: "Go to Orders" })).toBeTruthy();
  expect(api.getOrder).not.toHaveBeenCalled();
  expect(api.getOrderSurvey).not.toHaveBeenCalled();
});

it("routes an expired or inaccessible link to Orders and keeps a retry for a network error", async () => {
  jest.mocked(api.getOrderSurvey)
    .mockRejectedValueOnce(new Error("offline"))
    .mockRejectedValueOnce(new api.ApiError(404, { error: "order_not_found" }));
  await renderScreen(<OrderSurveyScreen />);
  await fireEvent.press(await screen.findByRole("button", { name: "Try again" }));
  expect(await screen.findByText("Survey unavailable")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Go to Orders" })).toBeTruthy();
});

it("does not label one survey with a different order's title or total", async () => {
  jest.mocked(api.getOrder).mockResolvedValue(surveyOrder({ id: "other", title: "Another order" }));
  await renderScreen(<OrderSurveyScreen />);
  expect(await screen.findByText("How was the delivery?")).toBeTruthy();
  expect(screen.queryByText("Another order")).toBeNull();
});

it("does not pop another screen if a skip finishes after leaving", async () => {
  let finish!: (result: api.OrderSurveyRead) => void;
  const response = new Promise<api.OrderSurveyRead>((resolve) => { finish = resolve; });
  jest.spyOn(api, "dismissOrderSurvey").mockReturnValue(response);
  await renderScreen(<OrderSurveyScreen />);
  await fireEvent.press(await screen.findByRole("button", { name: "Skip this survey" }));
  expect(api.dismissOrderSurvey).toHaveBeenCalledWith(mockOrderId);
  await screen.unmount();
  await act(async () => finish({ serverTime: new Date().toISOString(), survey: survey({ dismissedAt: new Date().toISOString() }) }));
  expect(mockBack).not.toHaveBeenCalled();
});
