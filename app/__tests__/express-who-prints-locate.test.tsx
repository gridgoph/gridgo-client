import { fireEvent, screen, waitFor } from "@testing-library/react-native";

import { PrinterStep } from "@/components/express/PrinterStep";
import { useExpress } from "@/store/express";
import { renderScreen } from "@/test/renderScreen";
import { printersRead, printerCard, seedWhoPrints } from "@/test/whoPrintsFixtures";

jest.mock("expo-router", () => ({ useRouter: () => ({ push: jest.fn(), back: jest.fn() }) }));
jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  listAddresses: jest.fn(async () => []),
}));
jest.mock("@/lib/deviceLocation", () => ({
  ...jest.requireActual("@/lib/deviceLocation"),
  requestCurrentLocation: jest.fn(async () => ({ status: "ok", point: { lat: 7.08, lng: 125.62 } })),
}));

it("on Pick up, the locate arrow looks from where the phone is", async () => {
  const read = printersRead([printerCard()]);
  seedWhoPrints({ fulfilment: "pickup", printers: read, shops: read.shops });
  await renderScreen(<PrinterStep />);
  fireEvent.press(screen.getByRole("button", { name: "Find where you are" }));
  await waitFor(() => expect(useExpress.getState().place).toMatchObject({ lat: 7.08, lng: 125.62, addressId: null, measured: true }));
});
