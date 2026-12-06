import { screen } from "@testing-library/react-native";

import { PlaceSheet } from "@/components/express/PaySheets";
import * as api from "@/lib/api";
import { renderScreen } from "@/test/renderScreen";

jest.mock("expo-router", () => ({ useRouter: () => ({ push: jest.fn() }) }));
jest.mock("@/lib/api", () => ({ ...jest.requireActual("@/lib/api"), listAddresses: jest.fn() }));

// A client with many saved places: the list scrolls inside the sheet instead of running off its foot.
it("lists saved places in a list that scrolls inside the sheet", async () => {
  const places = Array.from({ length: 9 }, (_, index) => ({
    id: `addr_${index}`,
    label: `Place ${index + 1}`,
    addressLine: `${index + 1} Acacia Street, Davao City`,
    point: { lat: 7.07, lng: 125.6 },
  }));
  jest.mocked(api.listAddresses).mockResolvedValue(places as unknown as api.ClientAddress[]);
  await renderScreen(<PlaceSheet open onClose={() => undefined} />);
  expect(await screen.findByText("Place 9")).toBeTruthy();
  expect(screen.getByTestId("place-sheet-list").type).toBe("RCTScrollView");
  expect(screen.getByText("Add a place")).toBeTruthy();
});
