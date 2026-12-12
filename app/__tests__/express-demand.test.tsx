import { act, screen } from "@testing-library/react-native";

import { PrinterStep } from "@/components/express/PrinterStep";
import * as api from "@/lib/api";
import { useExpress } from "@/store/express";
import { useSession } from "@/store/session";
import { renderScreen } from "@/test/renderScreen";
import { printersRead, printerCard, seedWhoPrints } from "@/test/whoPrintsFixtures";

jest.mock("expo-router", () => ({
  useRouter: () => ({ push: jest.fn(), back: jest.fn(), dismissTo: jest.fn(), dismiss: jest.fn(), replace: jest.fn() }),
}));
jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  listAddresses: jest.fn(async () => []),
  deadlineDays: jest.fn(async () => ({ days: [] })),
  recordFunnel: jest.fn(async () => undefined),
  sendExpressDemand: jest.fn(async () => undefined),
}));

const signIn = () =>
  useSession.setState({ user: { id: "client_1", name: "Test Client", email: "client@example.com", role: "client" }, token: "tok_test" } as never);

beforeEach(() => {
  jest.mocked(api.sendExpressDemand).mockReset().mockResolvedValue(undefined);
});

// Clients waiting (C2): one look per visit, with the job facts and nothing else.
it("tells GRIDGO once about the job when a signed-in client opens Who prints it?", async () => {
  signIn();
  seedWhoPrints();
  await renderScreen(<PrinterStep />);
  expect(await screen.findByTestId("printer-map")).toBeTruthy();
  expect(api.sendExpressDemand).toHaveBeenCalledTimes(1);
  expect(api.sendExpressDemand).toHaveBeenCalledWith({
    location: { lat: 7.07, lng: 125.61 },
    fulfillmentMode: "delivery",
    job: { productType: "documents", paper: "a4", colour: "bw", quantity: 4 },
  });
});

it("does not tell GRIDGO again when the map re-renders or the shops are read again", async () => {
  signIn();
  seedWhoPrints();
  await renderScreen(<PrinterStep />);
  expect(await screen.findByTestId("printer-map")).toBeTruthy();
  await act(async () => {
    useExpress.setState({ printers: printersRead([printerCard({ supplierId: "shop_9", name: "Late Print" })]) });
  });
  await act(async () => {
    useExpress.setState({ prints: useExpress.getState().prints.map((print) => ({ ...print, copies: 2 })) });
  });
  expect(api.sendExpressDemand).toHaveBeenCalledTimes(1);
});

it("never sends for a signed-out client", async () => {
  useSession.setState({ user: null, token: null } as never);
  seedWhoPrints();
  await renderScreen(<PrinterStep />);
  expect(await screen.findByTestId("printer-map")).toBeTruthy();
  expect(api.sendExpressDemand).not.toHaveBeenCalled();
});

it("keeps the map on screen and quiet when the look fails", async () => {
  jest.mocked(api.sendExpressDemand).mockRejectedValue(new api.ApiError(404, { error: "not_found" }));
  signIn();
  seedWhoPrints();
  await renderScreen(<PrinterStep />);
  expect(await screen.findByTestId("printer-map")).toBeTruthy();
  await act(async () => undefined);
  expect(api.sendExpressDemand).toHaveBeenCalledTimes(1);
  expect(screen.queryByText(/could not|try again|not found/i)).toBeNull();
});
