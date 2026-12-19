import { fireEvent, screen, waitFor } from "@testing-library/react-native";

import { PrinterStep } from "@/components/express/PrinterStep";
import * as api from "@/lib/api";
import { defaultPrint } from "@/lib/express";
import { useExpress } from "@/store/express";
import { renderScreen } from "@/test/renderScreen";
import { openKnockCard, seedKnockMap } from "@/test/knockFixtures";
import { WHO_PRINTS_FILE } from "@/test/whoPrintsFixtures";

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

// Redmi check, 19 Dec 2026: a PNG on a Documents order. The shop's listing does not take it,
// and the card said "This shop can't be knocked right now".
it("says the shop does not take the file's type, and what to add instead", async () => {
  jest.mocked(api.createExpressDraft).mockRejectedValue(new api.ApiError(409, {
    error: "artwork_file_format_not_accepted", message: "Choose an artwork file type accepted by this listing.",
    lineId: "cline_1", fileId: WHO_PRINTS_FILE.fileId, field: "artwork",
  }));
  seedKnockMap();
  const png = { ...WHO_PRINTS_FILE, detectedContentType: "image/png" } as api.StoredFile;
  useExpress.setState({ files: [png], prints: [defaultPrint(png)] });
  await renderScreen(<PrinterStep />);
  await openKnockCard();
  await fireEvent.press(await screen.findByRole("button", { name: /^Knock:/ }));
  expect(await screen.findByText("This shop doesn't take PNG files. Add a PDF or a Word file instead, or try another shop.")).toBeTruthy();
  expect(screen.queryByText(/can't be knocked/)).toBeNull();
  // The same files would be refused again: Knock goes, and the regular way stays.
  await waitFor(() => expect(screen.queryByRole("button", { name: /^Knock:/ })).toBeNull());
  expect(screen.getByRole("button", { name: "Order the regular way" })).toBeTruthy();
  expect(api.createExpressKnock).not.toHaveBeenCalled();
});
