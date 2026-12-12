import { fireEvent, screen, waitFor } from "@testing-library/react-native";

import { PrinterStep } from "@/components/express/PrinterStep";
import * as api from "@/lib/api";
import { renderScreen } from "@/test/renderScreen";
import { openKnockCard, seedKnockMap } from "@/test/knockFixtures";

jest.mock("expo-router", () => ({
  useRouter: () => ({ push: jest.fn(), back: jest.fn(), dismissTo: jest.fn(), dismiss: jest.fn(), replace: jest.fn() }),
}));

jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  listAddresses: jest.fn(async () => []),
  deadlineDays: jest.fn(async () => ({ days: [] })),
  recordFunnel: jest.fn(async () => undefined),
  discardExpressDraft: jest.fn(async () => undefined),
  createExpressDraft: jest.fn(),
  createExpressKnock: jest.fn(),
  readExpressKnock: jest.fn(),
}));

// The shop turned Night knocks off since the map was read: Knock goes, said plainly.
it("hides Knock when GRIDGO refuses the knock draft for this shop", async () => {
  jest.mocked(api.createExpressDraft).mockRejectedValue(new api.ApiError(409, { error: "night_knocks_off", nextOpeningAt: null }));
  seedKnockMap();
  await renderScreen(<PrinterStep />);
  await openKnockCard();
  await fireEvent.press(await screen.findByRole("button", { name: /^Knock:/ }));
  expect(await screen.findByText("This shop can't be knocked right now. Try another shop or order the regular way.")).toBeTruthy();
  await waitFor(() => expect(screen.queryByRole("button", { name: /^Knock:/ })).toBeNull());
  expect(screen.getByRole("button", { name: "Order the regular way" })).toBeTruthy();
  expect(api.createExpressKnock).not.toHaveBeenCalled();
});
