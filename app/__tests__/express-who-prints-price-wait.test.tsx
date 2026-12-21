import { act, fireEvent, screen } from "@testing-library/react-native";

import { PrinterStep } from "@/components/express/PrinterStep";
import { useExpressPrinterRead } from "@/hooks/useExpressPrinterRead";
import * as api from "@/lib/api";
import { defaultPrintV2 } from "@/lib/express";
import { specKey } from "@/lib/expressPreview";
import { useExpress } from "@/store/express";
import { renderScreen } from "@/test/renderScreen";
import { printerCard, printersRead, seedWhoPrints, WHO_PRINTS_FILE } from "@/test/whoPrintsFixtures";

jest.mock("expo-router", () => ({ useRouter: () => ({ push: jest.fn(), back: jest.fn(), dismissTo: jest.fn() }) }));
// Advance the pricing clock without stepping through ten seconds of loading animations.
jest.mock("@/hooks/useReducedMotion", () => ({ useReducedMotion: () => true }));
jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  listAddresses: jest.fn(async () => []),
  prepareExpressPreview: jest.fn(),
  readExpressPrinters: jest.fn(),
}));

function PrinterMapStep() {
  useExpressPrinterRead(true);
  return <PrinterStep />;
}

const print = defaultPrintV2(WHO_PRINTS_FILE);
const pending = { fileId: print.fileId, analysisKey: "k".repeat(64), status: "pending" };
const ready = { ...pending, status: "ready", outputFileId: "file_out", pages: [] };
const card = printerCard({ pricePending: true, quote: null, price: null });
const priced = printerCard({ price: { totalMinor: 4050, printedPages: 4, perPageMinor: 900, perPageMixed: false } });
const read = jest.mocked(api.readExpressPrinters);
const prepare = jest.mocked(api.prepareExpressPreview);

beforeEach(() => {
  jest.useFakeTimers();
  seedWhoPrints({
    fulfilment: "pickup", printVersion: 2, prints: [print], previews: { [specKey(print)]: pending },
    printers: null, shops: null,
  });
  read.mockReset().mockResolvedValueOnce({ ...printersRead([card]), pricesPending: true });
  prepare.mockReset();
});

afterEach(() => {
  useExpress.getState().reset();
  jest.useRealTimers();
});

it("keeps polling during a slow preparation and removes Try again as soon as prices arrive", async () => {
  prepare.mockResolvedValue([pending]);
  read.mockResolvedValueOnce(printersRead([priced]));
  void useExpress.getState().preparePreview();
  await renderScreen(<PrinterMapStep />);
  await act(async () => jest.advanceTimersByTimeAsync(10_000));
  expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
  expect(read).toHaveBeenCalledTimes(1);
  prepare.mockResolvedValueOnce([ready]);
  await act(async () => jest.advanceTimersByTimeAsync(550));
  expect(read).toHaveBeenCalledTimes(2);
  expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
  expect(screen.getByText("1 printer near you · prices are your total")).toBeTruthy();
});

it("clears Finding price… as soon as the preview settles on the first adaptive poll", async () => {
  prepare.mockResolvedValueOnce([pending]).mockResolvedValueOnce([ready]);
  read.mockResolvedValueOnce(printersRead([priced]));
  void useExpress.getState().preparePreview();
  await renderScreen(<PrinterMapStep />);
  await fireEvent(screen.getByTestId("printer-map"), "message", { nativeEvent: { data: JSON.stringify({ type: "printer", id: "shop_1" }) } });
  expect(screen.getByText("Finding price…")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Review order" })).toBeDisabled();

  // Still pending right before the 150 ms adaptive poll.
  await act(async () => jest.advanceTimersByTimeAsync(149));
  expect(prepare).toHaveBeenCalledTimes(1);
  expect(read).toHaveBeenCalledTimes(1);
  expect(screen.getByText("Finding price…")).toBeTruthy();

  // At 150 ms the preview settles, triggering the priced read immediately.
  await act(async () => jest.advanceTimersByTimeAsync(1));
  expect(prepare).toHaveBeenCalledTimes(2);
  expect(read).toHaveBeenCalledTimes(2);
  expect(screen.queryByText("Finding price…")).toBeNull();
  expect(screen.getByRole("button", { name: "Review order" })).toBeEnabled();
});

it("offers retry immediately on a failed poll and restarts the wait for the same pages", async () => {
  prepare.mockRejectedValueOnce(new Error("failed")).mockResolvedValue([pending]);
  await renderScreen(<PrinterMapStep />);
  await act(async () => useExpress.getState().preparePreview());
  expect(screen.getByText("GRIDGO could not check your pages. Try again.")).toBeTruthy();
  await fireEvent.press(screen.getByRole("button", { name: "Try again" }));
  expect(prepare.mock.calls[1][0]).toEqual(prepare.mock.calls[0][0]);
  expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
  await act(async () => jest.advanceTimersByTimeAsync(10_000));
  expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
});

it("retries both the initial shop list and the pages when neither has answered", async () => {
  prepare.mockImplementationOnce(() => new Promise(() => {})).mockResolvedValue([pending]);
  read.mockReset().mockImplementationOnce(() => new Promise(() => {}))
    .mockResolvedValueOnce({ ...printersRead([card]), pricesPending: true });
  void useExpress.getState().preparePreview();
  await renderScreen(<PrinterMapStep />);
  await act(async () => jest.advanceTimersByTimeAsync(10_000));
  await fireEvent.press(screen.getByRole("button", { name: "Try again" }));
  expect(prepare.mock.calls[0][1]?.aborted).toBe(true);
  expect(read.mock.calls[0][1]?.aborted).toBe(true);
  expect(read.mock.calls[1][0]).toEqual(read.mock.calls[0][0]);
  expect(screen.getByText("1 printer near you · finding prices…")).toBeTruthy();
});

it("offers retry after ten seconds across preparation and pricing, then replaces the stuck read on the open card", async () => {
  read.mockImplementationOnce(() => new Promise(() => {}))
    .mockResolvedValueOnce(printersRead([priced]));
  await renderScreen(<PrinterMapStep />);
  await fireEvent(screen.getByTestId("printer-map"), "message", { nativeEvent: { data: JSON.stringify({ type: "printer", id: "shop_1" }) } });
  expect(screen.getByText("Finding price…")).toBeTruthy();

  await act(async () => jest.advanceTimersByTimeAsync(8_000));
  await act(async () => useExpress.setState({ previews: { [specKey(print)]: ready } }));
  expect(read.mock.calls[1][0].files[0].previewKey).toBe(ready.analysisKey);
  await act(async () => jest.advanceTimersByTimeAsync(1_999));
  expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
  await act(async () => jest.advanceTimersByTimeAsync(1));
  expect(screen.getByText("Finding the price is taking longer than usual.")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Review order" })).toBeDisabled();

  await fireEvent.press(screen.getByRole("button", { name: "Try again" }));
  expect(read.mock.calls[1][1]?.aborted).toBe(true);
  expect(read.mock.calls[2][0]).toEqual(read.mock.calls[1][0]);
  expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
  expect(screen.getByRole("button", { name: "Review order" })).toBeEnabled();
});
