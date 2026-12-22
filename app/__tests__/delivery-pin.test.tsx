import { fireEvent, screen, waitFor } from "@testing-library/react-native";

import DeliveryPinChangeScreen from "@/app/order/delivery-pin";
import * as api from "@/lib/api";
import { renderScreen } from "@/test/renderScreen";

const mockBack = jest.fn();
jest.mock("expo-router", () => ({
  useLocalSearchParams: () => ({ orderId: "order-1" }),
  useRouter: () => ({ back: mockBack, canGoBack: () => true }),
}));
jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  getOrder: jest.fn(),
  previewDeliveryPin: jest.fn(),
  changeDeliveryPin: jest.fn(),
  newIdempotencyKey: jest.fn(),
}));
jest.mock("@/lib/geocode", () => ({
  ...jest.requireActual("@/lib/geocode"),
  reverseNominatim: jest.fn(async () => ({
    status: "ok", suggestion: { line1: "The new street", landmark: "", label: "The new street" },
  })),
}));
jest.mock("@/components/PinPicker", () => ({
  PinPicker: ({ onPick }: { onPick: (p: { lat: number; lng: number }) => void }) => {
    const { Button } = jest.requireActual("react-native");
    return <Button title="Move test pin" onPress={() => onPick({ lat: 7.08, lng: 125.62 })} />;
  },
}));

const point = { lat: 7.06, lng: 125.61, label: "12 Quimpo Blvd, Unit 3, Davao City (Side gate)" };
const pin: api.DeliveryPin = {
  version: 1, status: "pending", requestedAt: "2026-10-15T02:00:00.000Z", confirmedAt: null,
  point, original: point, zone: "nearby", notes: "Lobby", receiverName: "",
  canConfirm: true, canChange: true, changeUsed: false, change: null,
};
const order = { id: "order-1", state: "ready_for_dispatch", fulfillmentMode: "delivery", deliveryPin: pin } as api.Order;
const next = { lat: 7.08, lng: 125.62, label: "The new street, Davao City" };
const preview = { point: next, zone: "away", distanceMeters: 3500, deliveryFeeMinor: 9000, feeDifferenceMinor: 4000 };
const ack = "I understand this is my one pin change";

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(api.changeDeliveryPin).mockReset();
  jest.mocked(api.getOrder).mockResolvedValue(order);
  jest.mocked(api.previewDeliveryPin).mockReset().mockResolvedValue(preview);
  jest.mocked(api.newIdempotencyKey).mockReturnValue("pin-key");
});

async function choosePin() {
  await renderScreen(<DeliveryPinChangeScreen />);
  await fireEvent.press(await screen.findByText(/Move test pin/i));
}

it("restores the full original address and receiver after a failed order read", async () => {
  jest.mocked(api.getOrder).mockRejectedValueOnce(new Error("offline"));
  await renderScreen(<DeliveryPinChangeScreen />);
  await fireEvent.press(await screen.findByText("Try again"));
  expect(await screen.findByDisplayValue("12 Quimpo Blvd, Unit 3")).toBeTruthy();
  expect(screen.getByDisplayValue("Lobby")).toBeTruthy();
  expect(screen.getByDisplayValue("Side gate")).toBeTruthy();
  expect(api.previewDeliveryPin).not.toHaveBeenCalled();
});

it("keeps direct links to cash orders read-only even when the pin flag is true", async () => {
  jest.mocked(api.getOrder).mockResolvedValueOnce({ ...order, cash: { method: "cash", version: 1, status: "due" } });
  await renderScreen(<DeliveryPinChangeScreen />);
  expect(await screen.findByText("Back to the order")).toBeTruthy();
  expect(screen.queryByText(/Move test pin/i)).toBeNull();
  expect(api.previewDeliveryPin).not.toHaveBeenCalled();
});

it("retries a failed price for the same pin without saving anything", async () => {
  jest.mocked(api.previewDeliveryPin).mockRejectedValueOnce(new Error("offline"));
  await choosePin();
  await fireEvent.press(await screen.findByText("Retry price"));
  await waitFor(() => expect(api.previewDeliveryPin).toHaveBeenCalledTimes(2));
  expect(api.previewDeliveryPin).toHaveBeenLastCalledWith("order-1", next);
  expect(await screen.findByText(/₱40.00 more/)).toBeTruthy();
  expect(api.changeDeliveryPin).not.toHaveBeenCalled();
});

it("reviews the quote, requires consent and reuses an identical attempt after an interrupted save", async () => {
  jest.mocked(api.changeDeliveryPin).mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce(pin);
  await choosePin();
  await screen.findByText(/₱40.00 more/);
  await fireEvent.press(screen.getByText("Review pin"));
  expect(screen.getByText(next.label)).toBeTruthy();
  const save = screen.getByText("Save and pay ₱40.00");
  await fireEvent.press(save);
  expect(api.changeDeliveryPin).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByLabelText(ack));
  await fireEvent.press(save);
  expect(api.changeDeliveryPin).toHaveBeenCalledWith("order-1", {
    expectedVersion: 1, point: next, receiverName: "", notes: "Lobby", feeDifferenceMinor: 4000, acknowledgeOneChange: true,
  }, "pin-key");
  expect(mockBack).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByText("Save and pay ₱40.00"));
  expect(api.newIdempotencyKey).toHaveBeenCalledTimes(1);
  expect(api.changeDeliveryPin).toHaveBeenCalledTimes(2);
  expect(mockBack).toHaveBeenCalledTimes(1);
});

it("reloads and requotes a 409, preserving the chosen location but asking for fresh consent", async () => {
  jest.mocked(api.changeDeliveryPin).mockRejectedValueOnce(new api.ApiError(409, { error: "delivery_pin_fee_changed" }));
  jest.mocked(api.previewDeliveryPin).mockResolvedValueOnce(preview)
    .mockResolvedValue({ ...preview, deliveryFeeMinor: 10000, feeDifferenceMinor: 5000 });
  await choosePin();
  await screen.findByText(/₱40.00 more/);
  await fireEvent.press(screen.getByText("Review pin"));
  await fireEvent.press(screen.getByLabelText(ack));
  await fireEvent.press(screen.getByText("Save and pay ₱40.00"));
  expect(await screen.findByText(/₱50.00 more/)).toBeTruthy();
  expect(api.getOrder).toHaveBeenCalledTimes(2);
  expect(api.previewDeliveryPin).toHaveBeenLastCalledWith("order-1", next);
  await fireEvent.press(screen.getByText("Review pin"));
  expect(screen.getByLabelText(ack)).not.toBeChecked();
  expect(screen.queryByText("Save and pay ₱40.00")).toBeNull();
});
