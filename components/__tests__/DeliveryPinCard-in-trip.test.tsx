import { render, screen } from "@testing-library/react-native";

import { DeliveryPinCard } from "@/components/deliveryPin/DeliveryPinCard";
import type * as api from "@/lib/api";

jest.mock("@/components/DeliveryMap", () => ({ DeliveryMap: () => null }));
jest.mock("@/components/deliveryPin/PinPaymentForm", () => ({ PinPaymentForm: () => null }));

// 1210N review: after pickup nothing asks, but the card keeps the optional answer while GRIDGO allows it.
const point = { lat: 7.07, lng: 125.61, label: "12 Quimpo Blvd, Davao City" };
const pin: api.DeliveryPin = {
  version: 3, status: "pending", requestedAt: "2026-10-15T02:00:00.000Z", confirmedAt: null, point, zone: "away",
  notes: "", receiverName: "", changeUsed: false, canConfirm: true, canChange: false, original: point, change: null,
};
const props = { primary: false, onChangePin: jest.fn(), onUpdated: jest.fn(), onRefresh: jest.fn() };

it("keeps Yes, I'll be here and the receiver details on an unconfirmed pin out for delivery, with no pin change", async () => {
  await render(<DeliveryPinCard order={{ id: "ord_1", state: "out_for_delivery", fulfillmentMode: "delivery", deliveryPin: pin } as api.Order} {...props} />);
  expect(screen.getByText("Yes, I'll be here")).toBeTruthy();
  expect(screen.getByText("Add notes or someone else's name")).toBeTruthy();
  expect(screen.queryByText("Change pin")).toBeNull();
});
