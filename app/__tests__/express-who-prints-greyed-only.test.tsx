import { fireEvent, screen, waitFor } from "@testing-library/react-native";

import { PrinterStep } from "@/components/express/PrinterStep";
import { defaultPrint } from "@/lib/express";
import { ONE_FILE_CARRIED } from "@/lib/howSoon";
import { useExpress } from "@/store/express";
import { useHowSoon } from "@/store/howSoon";
import { useReorderJob } from "@/store/reorderJob";
import { renderScreen } from "@/test/renderScreen";
import { WHO_PRINTS_FILE, printerCard, printersRead, seedWhoPrints } from "@/test/whoPrintsFixtures";

const mockDismissTo = jest.fn();
const mockReplace = jest.fn();
jest.mock("expo-router", () => ({
  useRouter: () => ({ push: jest.fn(), back: jest.fn(), dismissTo: mockDismissTo, dismiss: jest.fn(), replace: mockReplace }),
}));
jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  listAddresses: jest.fn(async () => []),
  deadlineDays: jest.fn(async () => ({ days: [] })),
  recordFunnel: jest.fn(async () => undefined),
  discardExpressDraft: jest.fn(async () => undefined),
}));

// gridgo-client#498: shops exist but none can take this Express order. The
// map is not empty: it says so, and the regular way is one tap. That tap used
// to open Docs, whose only plain-document choice was Express again (captain,
// 7 December 2026): it now starts the regular order for the same product,
// with the file carried along.
it("says no printer can take it, and Order the regular way starts a regular document order with the file", async () => {
  const off = printerCard({ supplierId: "off", expressAvailable: false, unavailableReason: "product_not_offered", selectable: false });
  const file = { ...WHO_PRINTS_FILE, originalFilename: "thesis.pdf" };
  seedWhoPrints({
    fulfilment: "pickup",
    printers: printersRead([off]),
    shops: [],
    files: [file],
    prints: [{ ...defaultPrint(file), copies: 3, paper: "long" }],
  });
  await renderScreen(<PrinterStep />);

  expect(screen.getByText("No printer can take this Express order")).toBeTruthy();
  expect(screen.getByText("1 shop near you is on the map, but can't take this Express order. Tap it to see why.")).toBeTruthy();
  await fireEvent.press(screen.getByRole("button", { name: "Order the regular way" }));
  await waitFor(() =>
    expect(mockReplace).toHaveBeenCalledWith({
      pathname: "/request/when",
      params: { subcategory: "document_printing", category: "document_publication" },
    }),
  );
  expect(mockDismissTo).not.toHaveBeenCalled();
  expect(mockReplace).not.toHaveBeenCalledWith(expect.objectContaining({ pathname: "/express" }));
  expect(useExpress.getState().leaving).toBe(true);
  const job = useReorderJob.getState().job;
  // The one file comes along; no print choice does (review of #564).
  expect(job).toMatchObject({
    from: "express",
    subcategory: "document_printing",
    files: [{ fileId: "file_1", name: "thesis.pdf", contentType: "application/pdf" }],
    answers: { options: [], pricingUnit: null },
    lineId: null,
  });
  expect(job?.carriedLine).toBe(ONE_FILE_CARRIED);
  // Not under a question here: the question store starts afresh.
  expect(useHowSoon.getState().answer).toBeNull();
});
