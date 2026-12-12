import { fireEvent, screen } from "@testing-library/react-native";

import { PrinterStep } from "@/components/express/PrinterStep";
import * as api from "@/lib/api";
import { useExpress } from "@/store/express";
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

it("says a plain retry line when the phone is offline, and keeps Knock", async () => {
  jest.mocked(api.createExpressDraft).mockResolvedValue({ cartId: "cart_knock" } as api.ExpressDraft);
  jest.mocked(api.createExpressKnock).mockRejectedValue(new TypeError("Network request failed"));
  seedKnockMap();
  // The map read again finds no knock: Knock stays, with the retry line.
  useExpress.setState({ loadPrinters: jest.fn(async () => undefined) });
  await renderScreen(<PrinterStep />);
  await openKnockCard();
  await fireEvent.press(await screen.findByRole("button", { name: /^Knock:/ }));
  expect(await screen.findByText("Knock not sent. Check your connection and try again.")).toBeTruthy();
  expect(screen.getByRole("button", { name: /^Knock:/ })).toBeTruthy();
  // The knock may have been made: its draft is kept (review F1).
  expect(api.discardExpressDraft).not.toHaveBeenCalled();
});
