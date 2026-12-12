import { fireEvent, screen } from "@testing-library/react-native";

import { PlaceSheet } from "@/components/express/PaySheets";
import * as api from "@/lib/api";
import { CONNECTION_ERROR_MESSAGE, ConnectionError } from "@/lib/connectionError";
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

// A saved places read that failed says so with Try again, instead of an empty
// list that reads as "no saved places" (stuck "Cannot reach GRIDGO", 12 Dec).
it("says a failed saved places read and reads again on Try again", async () => {
  jest
    .mocked(api.listAddresses)
    .mockReset()
    .mockRejectedValueOnce(new ConnectionError())
    .mockResolvedValueOnce([
      { id: "addr_1", label: "Home", addressLine: "1 Acacia Street, Davao City", point: { lat: 7.07, lng: 125.6 } },
    ] as unknown as api.ClientAddress[]);
  await renderScreen(<PlaceSheet open onClose={() => undefined} />);
  expect(await screen.findByText(CONNECTION_ERROR_MESSAGE)).toBeTruthy();
  expect(screen.getByText("Saved places")).toBeTruthy();

  fireEvent.press(screen.getByText("Try again"));
  expect(await screen.findByText("Home")).toBeTruthy();
  expect(screen.queryByText(CONNECTION_ERROR_MESSAGE)).toBeNull();
  expect(api.listAddresses).toHaveBeenCalledTimes(2);
});
