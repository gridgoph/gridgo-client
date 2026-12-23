import { fireEvent, screen } from "@testing-library/react-native";

import { PrinterStep } from "@/components/express/PrinterStep";
import { useExpress } from "@/store/express";
import { renderScreen } from "@/test/renderScreen";
import { printerCard, printersRead, seedWhoPrints } from "@/test/whoPrintsFixtures";

jest.mock("expo-router", () => ({ useRouter: () => ({ push: jest.fn(), back: jest.fn(), dismissTo: jest.fn() }) }));
jest.mock("@/lib/api", () => ({ ...jest.requireActual("@/lib/api"), listAddresses: jest.fn(async () => []) }));

it("opens unavailable shops without a map tap and keeps a remote GPS fix out of the map framing only", async () => {
  const unavailable = { expressAvailable: false, unavailableReason: "product_not_offered", selectable: false } as const;
  const off = printerCard({ ...unavailable, supplierId: "off", name: "Davao East" });
  const home = printerCard({
    ...unavailable, supplierId: "home", name: "Hidden address", printerType: "home",
    barangay: "Buhangin", location: null, distanceApproximate: true,
  });
  const place = { lat: 37.4, lng: -122.1, label: "My location", addressId: null, measured: true };
  seedWhoPrints({ place, fulfilment: "pickup", printers: printersRead([off, home]), shops: [] });
  await renderScreen(<PrinterStep />);

  expect(screen.getByRole("button", { name: "Choose a place in Davao" })).toBeTruthy();
  await fireEvent.press(screen.getByRole("button", { name: "View printer list" }));
  expect(await screen.findByRole("button", { name: /^Home printer, / })).toBeTruthy();
  expect(screen.queryByText("Hidden address")).toBeNull();
  await fireEvent.press(screen.getByRole("button", { name: /^Davao East, / }));
  expect(await screen.findByLabelText("Davao East, can't take this Express order")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Order the regular way" })).toBeTruthy();
  expect(useExpress.getState().place).toEqual(place);
  expect(useExpress.getState().supplierId).toBeNull();
});
