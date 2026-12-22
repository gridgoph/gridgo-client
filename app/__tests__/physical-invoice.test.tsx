import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import type { ReactElement } from "react";
import { SafeAreaProvider } from "react-native-safe-area-context";

import PhysicalInvoiceScreen from "@/app/order/physical-invoice";

jest.mock("expo-router", () => ({
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), back: jest.fn() }),
  useLocalSearchParams: () => ({ orderId: "ord_1" }),
  useFocusEffect: (effect: () => void) => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { useEffect } = require("react");
    useEffect(effect, [effect]);
  },
}));

// The form comes back when Super Admin turns the switch on. The paused
// screen is `physical-invoice-hidden.test.tsx`.
jest.mock("@/lib/api", () => {
  const actual = jest.requireActual("@/lib/api");
  return {
    ...actual,
    getPhysicalInvoice: jest.fn(),
    requestPhysicalInvoice: jest.fn(),
    getSettings: jest.fn(),
  };
});

// eslint-disable-next-line @typescript-eslint/no-require-imports
const api = require("@/lib/api");

const frame = { x: 0, y: 0, width: 390, height: 844 };
const insets = { top: 0, left: 0, right: 0, bottom: 0 };
const wrap = (node: ReactElement) => (
  <SafeAreaProvider initialMetrics={{ frame, insets }}>{node}</SafeAreaProvider>
);

describe("physical invoice request", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    api.getSettings.mockResolvedValue({
      issueWindowHours: 24,
      serviceFeeRateBps: 1000,
      deliveryFeeBands: [],
      physicalInvoiceRequestsEnabled: true,
    });
  });

  it("asks for the contact, the office and the hours", async () => {
    api.getPhysicalInvoice.mockResolvedValue(null);
    await render(wrap(<PhysicalInvoiceScreen />));

    expect(await screen.findByText("Request a physical invoice")).toBeTruthy();
    expect(screen.getByLabelText("Contact person")).toBeTruthy();
    expect(screen.getByLabelText("Office address")).toBeTruthy();
    expect(screen.getByLabelText("Operating hours")).toBeTruthy();
    expect(screen.getByText(/Your order delivery stays the same/)).toBeTruthy();
  });

  it.each([403, 404])("routes away from an inaccessible invoice (%d)", async (status) => {
    api.getPhysicalInvoice.mockRejectedValueOnce(
      new api.ApiError(status, { error: status === 403 ? "forbidden" : "order_not_found" }),
    );
    await render(wrap(<PhysicalInvoiceScreen />));
    expect(await screen.findByRole("button", { name: "Go to Orders" })).toBeTruthy();
    expect(screen.queryByText("View this order")).toBeNull();
    expect(screen.queryByText("Send request")).toBeNull();
  });

  it("offers a retry when the switch is unreachable, without suggesting a pause", async () => {
    api.getPhysicalInvoice.mockResolvedValue(null);
    api.getSettings.mockRejectedValueOnce(new TypeError("offline"));
    await render(wrap(<PhysicalInvoiceScreen />));
    expect(await screen.findByText("Invoice didn’t load")).toBeTruthy();
    expect(screen.queryByText("Printed invoices unavailable")).toBeNull();
    expect(screen.queryByText("Send request")).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByLabelText("Contact person")).toBeTruthy();
    await fireEvent.press(screen.getByText("Send request"));
    expect(screen.getByText("Name the person GRIDGO should ask for.")).toBeTruthy();
    expect(api.requestPhysicalInvoice).not.toHaveBeenCalled();
  });

  it("shows an existing invoice even when the switch cannot be read", async () => {
    api.getPhysicalInvoice.mockResolvedValue({
      contactPerson: "Ana Reyes", officeAddress: "Office", operatingHours: "Weekdays",
      requestedAt: "2026-09-21T06:00:00.000Z", orderId: "ord_1",
    });
    api.getSettings.mockRejectedValueOnce(new TypeError("offline"));
    await render(wrap(<PhysicalInvoiceScreen />));
    expect(await screen.findByText("Physical invoice requested")).toBeTruthy();
    expect(screen.getByText("Ana Reyes")).toBeTruthy();
    expect(screen.queryByText("Send request")).toBeNull();
  });

  it("reconciles a duplicate across a failed reread without resending the request", async () => {
    api.getPhysicalInvoice.mockResolvedValueOnce(null)
      .mockRejectedValueOnce(new TypeError("offline"))
      .mockResolvedValueOnce({
        contactPerson: "On file", officeAddress: "Office", operatingHours: "Weekdays",
        requestedAt: "2026-09-21T06:00:00.000Z", orderId: "ord_1",
      });
    api.requestPhysicalInvoice.mockRejectedValueOnce(
      new api.ApiError(409, { error: "physical_invoice_already_requested" }),
    );
    await render(wrap(<PhysicalInvoiceScreen />));
    await fireEvent.changeText(await screen.findByLabelText("Contact person"), "Ana");
    await fireEvent.changeText(screen.getByLabelText("Office address"), "12 Laurel");
    await fireEvent.changeText(screen.getByLabelText("Operating hours"), "9am–5pm");
    await fireEvent.press(screen.getByText("Send request"));
    await fireEvent.press(await screen.findByRole("button", { name: "Try again" }));
    expect(await screen.findByText("On file")).toBeTruthy();
    expect(api.requestPhysicalInvoice).toHaveBeenCalledTimes(1);
  });

  it("sends the three fields", async () => {
    api.getPhysicalInvoice.mockResolvedValue(null);
    api.requestPhysicalInvoice.mockResolvedValue({
      orderId: "ord_1",
      contactPerson: "Ana Reyes",
      officeAddress: "12 Laurel",
      operatingHours: "Mon–Fri 9am–5pm",
      requestedAt: "2026-09-21T06:00:00.000Z",
    });

    await render(wrap(<PhysicalInvoiceScreen />));
    await screen.findByText("Request a physical invoice");

    await fireEvent.changeText(screen.getByLabelText("Contact person"), "Ana Reyes");
    await fireEvent.changeText(screen.getByLabelText("Office address"), "12 Laurel");
    await fireEvent.changeText(screen.getByLabelText("Operating hours"), "Mon–Fri 9am–5pm");
    await waitFor(() =>
      expect(screen.getByLabelText("Operating hours").props.value).toBe("Mon–Fri 9am–5pm"),
    );
    await fireEvent.press(screen.getByText("Send request"));

    await waitFor(() =>
      expect(api.requestPhysicalInvoice).toHaveBeenCalledWith("ord_1", {
        contactPerson: "Ana Reyes",
        officeAddress: "12 Laurel",
        operatingHours: "Mon–Fri 9am–5pm",
      }),
    );
    expect(await screen.findByText("Physical invoice requested")).toBeTruthy();
  });

  it("shows the promised delivery when GRIDGO has set one", async () => {
    api.getPhysicalInvoice.mockResolvedValue({
      orderId: "ord_1",
      contactPerson: "Ana Reyes",
      officeAddress: "12 Laurel",
      operatingHours: "Mon–Fri 9am–5pm",
      requestedAt: "2026-09-21T06:00:00.000Z",
      promisedDeliveryAt: "2026-09-21T02:00:00.000Z",
    });

    await render(wrap(<PhysicalInvoiceScreen />));

    expect(await screen.findByText("Promised delivery")).toBeTruthy();
    expect(screen.getByText("Physical invoice requested")).toBeTruthy();
  });
});
