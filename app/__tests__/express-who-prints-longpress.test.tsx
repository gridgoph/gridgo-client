import { fireEvent, screen, waitFor } from "@testing-library/react-native";

import { PrinterStep } from "@/components/express/PrinterStep";
import { reverseNominatim } from "@/lib/geocode";
import { useExpress } from "@/store/express";
import { renderScreen } from "@/test/renderScreen";
import { printerCard, printersRead, seedWhoPrints } from "@/test/whoPrintsFixtures";

jest.mock("expo-router", () => ({ useRouter: () => ({ push: jest.fn(), back: jest.fn() }) }));
jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  listAddresses: jest.fn(async () => []),
}));
jest.mock("@/lib/geocode", () => ({
  ...jest.requireActual("@/lib/geocode"),
  reverseNominatim: jest.fn(),
}));

// gridgo-client#499 (6BACB8FC): a long press on the map drops a pin, says
// where it is, and the map looks from there once the client says so.
it("a long press asks 'Use this spot?' with the address, then finds printers from there", async () => {
  jest.mocked(reverseNominatim).mockResolvedValue({
    status: "ok",
    suggestion: {
      id: "osm_1",
      label: "Roxas Avenue",
      line1: "Roxas Avenue",
      landmark: "",
      completeAddress: "Roxas Avenue, Poblacion District, Davao City",
      point: { lat: 7.0712, lng: 125.6101 },
    },
  });
  const read = printersRead([printerCard({ supplierId: "shop_b", name: "Sample Print Hub" })]);
  seedWhoPrints({ fulfilment: "pickup", printers: read, shops: read.shops });
  await renderScreen(<PrinterStep />);

  fireEvent(screen.getByTestId("printer-map"), "message", {
    nativeEvent: { data: JSON.stringify({ type: "longpress", lat: 7.0712, lng: 125.6101 }) },
  });

  expect(await screen.findByText("Use this spot?")).toBeTruthy();
  expect(await screen.findByText("Roxas Avenue, Poblacion District, Davao City")).toBeTruthy();
  expect(reverseNominatim).toHaveBeenCalledWith({ lat: 7.0712, lng: 125.6101 }, expect.any(String), undefined, expect.anything());

  fireEvent.press(screen.getByRole("button", { name: "Use this spot" }));
  await waitFor(() =>
    expect(useExpress.getState().place).toEqual({ lat: 7.0712, lng: 125.6101, label: "Roxas Avenue", addressId: null }),
  );
  expect(screen.queryByText("Use this spot?")).toBeNull();
});
