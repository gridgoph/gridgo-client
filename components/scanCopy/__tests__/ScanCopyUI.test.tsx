import { fireEvent, screen } from "@testing-library/react-native";

import { ExpressHeaderPill } from "@/components/express/ExpressChrome";
import { FilesStep } from "@/components/express/FilesStep";
import { PreviewFooter, PreviewStep } from "@/components/express/PreviewStep";
import { DropOffOrderCard } from "@/components/scanCopy/DropOffOrderCard";
import * as api from "@/lib/api";
import { useExpress } from "@/store/express";
import { usePlatformSettings } from "@/store/platformSettings";
import { renderScreen } from "@/test/renderScreen";

jest.mock("expo-router", () => ({
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), back: jest.fn() }),
}));
jest.mock("expo-router/react-navigation", () => ({ HeaderTitle: () => null }));
jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  respondScanCopyCorrection: jest.fn(),
}));

const BASE_SETTINGS = {
  deliveryFeeBands: [],
  serviceFeeRateBps: 0,
  issueWindowHours: 24,
  expressDesignLinks: true,
} as unknown as api.PlatformSettings;

afterEach(() => {
  useExpress.getState().reset();
  usePlatformSettings.setState({ settings: null });
  jest.clearAllMocks();
});

describe("Scan and Copy client UI", () => {
  it("hides the paper-copy entry when scanAndCopy is off", async () => {
    usePlatformSettings.setState({
      settings: { ...BASE_SETTINGS, scanAndCopy: { enabled: false, minimumScanFeeMinor: 500 } },
    });
    await renderScreen(<FilesStep />);
    expect(screen.queryByTestId("scan-copy-entry-button")).toBeNull();
    expect(screen.queryByText("I have a paper copy")).toBeNull();
  });

  // An API from before Scan and Copy sends no such setting at all, even with a draft left on the phone.
  it("hides the paper-copy entry when the settings have no scanAndCopy", async () => {
    usePlatformSettings.setState({ settings: BASE_SETTINGS });
    useExpress.getState().addPaperOriginal("a4");
    await renderScreen(<FilesStep />);
    expect(BASE_SETTINGS).not.toHaveProperty("scanAndCopy");
    expect(screen.queryByTestId("scan-copy-entry-button")).toBeNull();
    expect(screen.queryByTestId("scan-copy-dropoff-notice")).toBeNull();
    expect(screen.queryByText(/paper copy|paper original/i)).toBeNull();
  });

  it("shows 'I have a paper copy' with NEW tag when scanAndCopy is on", async () => {
    usePlatformSettings.setState({
      settings: { ...BASE_SETTINGS, scanAndCopy: { enabled: true, minimumScanFeeMinor: 500 } },
    });
    await renderScreen(<FilesStep />);
    expect(screen.getByTestId("scan-copy-entry-button")).toBeTruthy();
    expect(screen.getByText("I have a paper copy")).toBeTruthy();
    expect(screen.getByText("NEW")).toBeTruthy();
  });

  it("switches the header badge to DROP-OFF and shows Paper original card + disabled uploads", async () => {
    usePlatformSettings.setState({
      settings: { ...BASE_SETTINGS, scanAndCopy: { enabled: true, minimumScanFeeMinor: 500 } },
    });
    useExpress.getState().addPaperOriginal("a1");
    useExpress.getState().setPaperSheets(3);

    await renderScreen(
      <>
        <ExpressHeaderPill />
        <FilesStep />
      </>,
    );

    expect(screen.getByTestId("dropoff-pill")).toBeTruthy();
    expect(screen.getByText("DROP-OFF")).toBeTruthy();
    expect(screen.getByText(/Switched from Express to Drop-off\./)).toBeTruthy();
    expect(screen.getByTestId("paper-original-card")).toBeTruthy();
    expect(screen.getByText("Paper original")).toBeTruthy();
    expect(screen.getByText("Size of your original")).toBeTruthy();
    expect(screen.getByTestId("paper-sheets-count").props.children).toBe(3);
    expect(
      screen.getByText("A paper original can't be mixed with uploaded files in one order."),
    ).toBeTruthy();
  });

  it("keeps the chosen day note when opened from Plan it for later", async () => {
    usePlatformSettings.setState({
      settings: { ...BASE_SETTINGS, scanAndCopy: { enabled: true, minimumScanFeeMinor: 500 } },
    });
    useExpress.getState().setScheduledDate("2026-12-22");
    useExpress.getState().addPaperOriginal("a4");

    await renderScreen(<FilesStep />);
    expect(screen.getByText(/Drop-off for Dec 22\./)).toBeTruthy();
  });

  it("shows a paper card on Preview with pages equal to sheets and drop-off line under Looks right", async () => {
    usePlatformSettings.setState({
      settings: { ...BASE_SETTINGS, scanAndCopy: { enabled: true, minimumScanFeeMinor: 500 } },
    });
    useExpress.getState().addPaperOriginal("a1");
    useExpress.getState().setPaperSheets(3);

    await renderScreen(
      <>
        <PreviewStep />
        <PreviewFooter onContinue={jest.fn()} />
      </>,
    );

    expect(screen.getByTestId("paper-original-preview-card")).toBeTruthy();
    expect(screen.getByText("Paper original · A1")).toBeTruthy();
    expect(screen.getByText("3 sheets (3 pages) · Drop off at shop")).toBeTruthy();
    expect(screen.getByTestId("preview-looks-right-subtitle").props.children).toBe(
      "Drop off your original; shop sets ready time then",
    );
    expect(screen.queryByText(/60 s/)).toBeNull();
  });

  it("renders the Drop-off order card with 4-digit code, shop actions, and 5 steps", async () => {
    const order = {
      id: "ord_2419",
      orderType: "scan_copy",
      state: "payment_authorized",
      paymentStatus: "paid",
      paymentMethod: "qr_manual",
      fulfillmentMode: "pickup",
      totalMinor: 28400,
      pickup: { lat: 7.07, lng: 125.61, label: "Ground floor, Sample St., Davao City" },
      scanCopy: {
        isPaperOriginal: true,
        badge: "DROP-OFF",
        status: "awaiting_dropoff",
        originalSize: "a1",
        originalSizeLabel: "A1",
        sheets: 3,
        copies: 1,
        totalPrints: 3,
        printPaper: "a1",
        colour: "bw",
        sides: "one",
        timingMode: "asap",
        walletProvider: "GCash",
        paidAt: "2026-12-19T06:00:00.000Z",
        originalReturned: false,
        dropOffCode: "4821",
        shop: {
          supplierId: "sup_1",
          name: "Sample Print Hub",
          address: "Ground floor, Sample St., Davao City",
          location: { lat: 7.07, lng: 125.61, label: "Ground floor, Sample St., Davao City" },
          hoursLabel: "Open until 7:00 PM",
          openUntil: "7:00 PM",
        },
        pricing: { sheets: 3, copies: 1, totalPrints: 3, clientTotalMinor: 28400, deliveryFeeMinor: 0 },
      },
    } as unknown as api.Order;

    await renderScreen(
      <DropOffOrderCard order={order} onReload={jest.fn()} onFullDetails={jest.fn()} />,
    );

    expect(screen.getByText("PAID · BRING YOUR ORIGINAL")).toBeTruthy();
    expect(screen.getByTestId("dropoff-code-digits")).toBeTruthy();
    expect(screen.getByText("4")).toBeTruthy();
    expect(screen.getByText("8")).toBeTruthy();
    expect(screen.getByText("2")).toBeTruthy();
    expect(screen.getByText("1")).toBeTruthy();
    expect(screen.getByText("Show this drop-off code at the counter")).toBeTruthy();
    expect(screen.getByText("Sample Print Hub")).toBeTruthy();
    expect(screen.getByText("Ground floor, Sample St., Davao City · Open until 7:00 PM")).toBeTruthy();
    expect(screen.getByText("Directions")).toBeTruthy();
    expect(screen.getByText("Message shop")).toBeTruthy();
    expect(screen.getByText("Paid")).toBeTruthy();
    expect(screen.getByText("Drop off your original")).toBeTruthy();
    expect(screen.getByText("Scanning and printing")).toBeTruthy();
    expect(screen.getByText("Ready for pickup")).toBeTruthy();
    expect(screen.getByText("Original returned to you")).toBeTruthy();
  });

  it("lets the client approve a counter size/sheet correction", async () => {
    const respond = api.respondScanCopyCorrection as jest.MockedFunction<typeof api.respondScanCopyCorrection>;
    const onReload = jest.fn();
    respond.mockResolvedValue({ order: {} as api.Order });

    const order = {
      id: "ord_corr",
      orderType: "scan_copy",
      state: "payment_authorized",
      paymentStatus: "paid",
      fulfillmentMode: "pickup",
      totalMinor: 28400,
      scanCopy: {
        isPaperOriginal: true,
        badge: "DROP-OFF",
        status: "correction_pending",
        originalSize: "a3",
        originalSizeLabel: "A3",
        sheets: 3,
        copies: 1,
        totalPrints: 3,
        printPaper: "a3",
        colour: "bw",
        sides: "one",
        timingMode: "asap",
        paidAt: "2026-12-19T06:00:00.000Z",
        originalReturned: false,
        dropOffCode: "4821",
        pendingCorrection: {
          id: "cor_1",
          status: "pending_client",
          reason: "Measured as A1 at counter (4 sheets)",
          fromSize: "a3",
          fromSizeLabel: "A3",
          fromSheets: 3,
          toSize: "a1",
          toSizeLabel: "A1",
          toSheets: 4,
          oldTotalMinor: 28400,
          newTotalMinor: 39600,
          differenceMinor: 11200,
          direction: "increase",
        },
        shop: {
          supplierId: "sup_1",
          name: "Sample Print Hub",
          address: "Sample St.",
          location: null,
          hoursLabel: "Open until 7:00 PM",
          openUntil: "7:00 PM",
        },
      },
    } as unknown as api.Order;

    await renderScreen(
      <DropOffOrderCard order={order} onReload={onReload} onFullDetails={jest.fn()} />,
    );

    expect(screen.getByTestId("scan-copy-correction-card")).toBeTruthy();
    expect(screen.getByText("Shop updated your original")).toBeTruthy();
    fireEvent.press(screen.getByText("Approve"));
    expect(respond).toHaveBeenCalledWith("ord_corr", {
      correctionId: "cor_1",
      decision: "approve",
    });
  });
});
