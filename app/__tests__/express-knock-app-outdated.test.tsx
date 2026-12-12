import { fireEvent, screen, waitFor } from "@testing-library/react-native";

import { PrinterStep } from "@/components/express/PrinterStep";
import * as api from "@/lib/api";
import { renderScreen } from "@/test/renderScreen";
import { KNOCKABLE, knockCard, openKnockCard, seedKnockMap } from "@/test/knockFixtures";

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

/*
 * gridgo-api#646: a closed shop whose app is too old to answer a knock. The
 * map says so with `reason: "shop_app_outdated"`, and a knock that races it
 * is refused with the same code. Either way Knock goes, without a line.
 */

it("offers no Knock on a card whose shop app cannot answer one", async () => {
  seedKnockMap(knockCard({ ...KNOCKABLE, canKnock: false, reason: "shop_app_outdated" }));
  await renderScreen(<PrinterStep />);
  await openKnockCard();
  expect(await screen.findByRole("button", { name: "Order the regular way" })).toBeTruthy();
  expect(screen.queryByRole("button", { name: /^Knock:/ })).toBeNull();
});

// Two events: last in this file.
it("hides Knock quietly when GRIDGO refuses the knock as shop_app_outdated", async () => {
  jest.mocked(api.createExpressDraft).mockResolvedValue({ cartId: "cart_knock" } as Awaited<ReturnType<typeof api.createExpressDraft>>);
  jest.mocked(api.createExpressKnock).mockRejectedValue(new api.ApiError(409, { error: "shop_app_outdated" }));
  seedKnockMap();
  await renderScreen(<PrinterStep />);
  await openKnockCard();
  await fireEvent.press(await screen.findByRole("button", { name: /^Knock:/ }));
  await waitFor(() => expect(screen.queryByRole("button", { name: /^Knock:/ })).toBeNull());
  expect(api.createExpressKnock).toHaveBeenCalledTimes(1);
  expect(screen.queryByTestId("knock-refusal")).toBeNull();
  expect(screen.queryByTestId("knock-error")).toBeNull();
  expect(screen.getByRole("button", { name: "Order the regular way" })).toBeTruthy();
});
