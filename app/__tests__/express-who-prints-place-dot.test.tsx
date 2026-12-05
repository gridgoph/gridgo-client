import { screen } from "@testing-library/react-native";

import { PrinterStep } from "@/components/express/PrinterStep";
import { renderScreen } from "@/test/renderScreen";
import { seedWhoPrints } from "@/test/whoPrintsFixtures";

jest.mock("expo-router", () => ({ useRouter: () => ({ push: jest.fn(), back: jest.fn() }) }));
jest.mock("@/lib/api", () => ({ ...jest.requireActual("@/lib/api"), listAddresses: jest.fn(async () => []) }));

// Review of #543: a saved address is not "where you are". Only a point the
// phone measured is named that, and drawn as the blue dot (lib/mapHtml.ts).
it("names the recentre button for a saved place without calling it where you are", async () => {
  seedWhoPrints();
  await renderScreen(<PrinterStep />);
  expect(screen.getByRole("button", { name: "Back to your place" })).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Back to where you are" })).toBeNull();
});

it("names it where you are for the phone's own location", async () => {
  seedWhoPrints({ fulfilment: "pickup", place: { lat: 7.07, lng: 125.61, label: "My location", addressId: null, measured: true } });
  await renderScreen(<PrinterStep />);
  expect(screen.getByRole("button", { name: "Back to where you are" })).toBeTruthy();
});
