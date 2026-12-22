import { invalidate } from "@/lib/live";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react-native";
import type { ReactElement } from "react";
import { SafeAreaProvider } from "react-native-safe-area-context";

import OrderDetailScreen from "@/app/order/[id]";
import { OrderCard } from "@/components/OrderCard";
import type { Order, PlatformSettings } from "@/lib/api";
import { useOrderPayment } from "@/store/checkoutPayment";
import { useOrderSections } from "@/store/orderSections";
import { usePlatformSettings } from "@/store/platformSettings";
import { expectNoServiceFee, feeSettings, setServiceFeeSwitch } from "@/test/serviceFeeSwitch";
import { imageSource } from "@/test/imageSource";

const mockBack = jest.fn();
const mockReplace = jest.fn();
const mockCanGoBack = jest.fn(() => true);
const mockStackOptions = jest.fn((_options: unknown) => null);

jest.mock("expo-router", () => ({
  useRouter: () => ({
    push: jest.fn(),
    replace: (...args: unknown[]) => mockReplace(...args),
    back: mockBack,
    canGoBack: () => mockCanGoBack(),
  }),
  // The screen sets its own header options when there is no history behind it.
  // Only the options matter here, so the element renders nothing.
  Stack: {
    Screen: ({ options }: { options: unknown }) =>
      mockStackOptions(options) ?? null,
  },
  useLocalSearchParams: () => ({ id: "ord_demo_1" }),
  useFocusEffect: (effect: () => void) => {
    // Required inside the factory: jest.mock is hoisted above imports.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { useEffect } = require("react");
    useEffect(effect, [effect]);
  },
}));

jest.mock("expo-document-picker", () => ({
  getDocumentAsync: jest.fn(async () => ({ canceled: true, assets: null })),
}));

// The delivery map routes through OSRM. Tests must not touch the network, and
// the route the card draws should be a fact of the test, not of the internet.
jest.mock("@/lib/osrm", () => {
  const actual = jest.requireActual("@/lib/osrm");
  return { ...actual, fetchRoute: jest.fn() };
});

// eslint-disable-next-line @typescript-eslint/no-require-imports
const osrm = require("@/lib/osrm");

jest.mock("@/lib/api", () => {
  const actual = jest.requireActual("@/lib/api");
  return {
    ...actual,
    getOrder: jest.fn(),
    // No handover credential: an order made ready before the switch (gridgo-api#125).
    getOrderHandover: jest.fn(async () => null),
    getTaxonomy: jest.fn(async () => ({
      categories: [],
      materials: [],
      finishes: [],
    })),
    listCatalog: jest.fn(),
    listZones: jest.fn(),
    listIssues: jest.fn(),
    getSettings: jest.fn(),
    getRiderTracking: jest.fn(),
    getFileDownloadUrl: jest.fn(),
    submitPayment: jest.fn(),
  };
});

// eslint-disable-next-line @typescript-eslint/no-require-imports
const api = require("@/lib/api");

/** GRIDGO's judgement of a fresh fix (gridgo-api#217). */
const liveTracking = {
  status: "live",
  refreshIntervalSeconds: 20,
  staleAfterSeconds: 120,
  settingsVersion: 3,
  lastUpdatedAt: new Date().toISOString(),
  ageSeconds: 4,
  stale: false,
  message: null,
};

const baseOrder: Order = {
  id: "ord_demo_1",
  clientId: "user_client",
  supplierId: "user_supplier",
  riderId: null,
  state: "production",
  productId: "prod_tarpaulin",
  title: "Grand opening tarpaulin",
  quantity: 2,
  size: "3x6 ft",
  material: "13oz tarpaulin",
  deadline: "2026-08-15T10:00:00+08:00",
  address: "12 J.P. Laurel Ave, Bajada, Davao City",
  zone: "davao_central",
  // The captain's worked example: a ₱1,000 supplier price reaches the client
  // as ₱1,100 print + ₱25 delivery = ₱1,125. Commission is nowhere in it.
  subtotalMinor: 110000,
  deliveryFeeMinor: 2500,
  totalMinor: 112500,
  downpaymentMinor: 84375,
  balanceMinor: 28125,
  priceRange: {
    subtotalMinMinor: 110000,
    subtotalMaxMinor: 110000,
    deliveryFeeStatus: "final",
  },
  payments: {
    downpayment: {
      amountMinor: 84375,
      method: "qr_manual",
      status: "confirmed",
      reference: "GCASH-ABC123",
      submittedAt: "2026-08-09T09:00:00+08:00",
      confirmedAt: "2026-08-09T09:30:00+08:00",
    },
    balance: {
      amountMinor: 28125,
      method: "qr_manual",
      status: "not_submitted",
      reference: null,
      submittedAt: null,
      confirmedAt: null,
    },
  },
  paymentMethod: "qr_manual",
  paymentStatus: "downpayment_confirmed",
  promisedDate: null,
  artworkName: "opening-banner.pdf",
  artworkFileIds: [],
  createdAt: "2026-08-08T10:00:00+08:00",
  updatedAt: "2026-08-09T10:00:00+08:00",
  timeline: [
    {
      at: "2026-08-08T10:00:00+08:00",
      state: "submitted",
      by: "user_client",
      note: "",
    },
    {
      at: "2026-08-09T10:00:00+08:00",
      state: "production",
      by: "user_supplier",
      note: "On the press this afternoon",
    },
  ],
};

function renderInSafeArea(ui: ReactElement) {
  return render(ui, {
    wrapper: ({ children }) => (
      <SafeAreaProvider
        initialMetrics={{
          frame: { x: 0, y: 0, width: 390, height: 844 },
          insets: { top: 47, left: 0, right: 0, bottom: 34 },
        }}
      >
        {children}
      </SafeAreaProvider>
    ),
  });
}

function setOrder(patch: Partial<Order>) {
  api.getOrder.mockResolvedValue({ ...baseOrder, ...patch });
}

describe("OrderDetailScreen", () => {
  beforeEach(() => {
    // The record's sections open, as a client who keeps them open sees them.
    // Folding itself is tested in order-detail-sections.test.tsx.
    useOrderSections.setState({
      open: { history: true, specifications: true, artwork: true, payment: true, approval: true },
    });
    // Operations shows the fee, as on dev today; the switch-off case is its own test.
    setServiceFeeSwitch(true);
    mockReplace.mockClear();
    mockStackOptions.mockClear();
    mockCanGoBack.mockReturnValue(true);
    setOrder({});
    api.listCatalog.mockResolvedValue([
      {
        id: "prod_tarpaulin",
        name: "Tarpaulin / Banner",
        family: "banner",
        basePriceMinor: 45000,
        unit: "sqm",
      },
    ]);
    api.listZones.mockResolvedValue([
      {
        id: "zone_central",
        code: "davao_central",
        name: "Davao Central (Bajada / JP Laurel)",
        active: true,
      },
    ]);
    api.listIssues.mockResolvedValue([]);
    api.getSettings.mockResolvedValue({
      issueWindowHours: 24,
      deliveryFeeBands: [{ maxDistanceMeters: null, feeMinor: 2500 }],
    });
    api.submitPayment.mockImplementation(async () => ({
      ...baseOrder,
      state: "downpayment_review",
    }));
    api.getRiderTracking.mockResolvedValue({ ping: null, tracking: null });
    api.getFileDownloadUrl.mockRejectedValue(new Error("no file"));
    osrm.fetchRoute.mockResolvedValue({
      routed: true,
      distanceMetres: 4200,
      durationSeconds: 600,
      coordinates: [
        [125.6085, 7.064],
        [125.6137, 7.0853],
      ],
      statusLabel: null,
    });
  });

  it("shows the same client promise in the order summary", async () => {
    await render(
      <OrderCard
        order={{ ...baseOrder, promiseBy: "2026-09-26T06:00:00.000Z" }}
        onPress={() => undefined}
      />,
    );
    expect(screen.getByText("Ready by Sat, Sep 26, 2026 · 2:00 PM")).toBeTruthy();
    expect(screen.getByText("Includes artwork review, jobs ahead and opening hours.")).toBeTruthy();
  });

  it.each(["production", "out_for_delivery"])("uses only the client promise in %s", async (state) => {
    setOrder({
      state,
      promiseBy: "2026-09-26T06:00:00.000Z",
      promisedDate: "2026-09-25T06:00:00.000Z",
    });
    await renderInSafeArea(<OrderDetailScreen />);
    expect(await screen.findByText("Ready by Sat, Sep 26, 2026 · 2:00 PM")).toBeTruthy();
    await fireEvent.press(screen.getByRole("tab", { name: "Details" }));
    expect(screen.getByText("Ready by Sat, Sep 26, 2026 · 2:00 PM")).toBeTruthy();
    expect(screen.getByText("Includes artwork review, jobs ahead and opening hours.")).toBeTruthy();
    expect(screen.queryByText(/Supplier promised|Promised by/)).toBeNull();
  });

  it("updates an already open order from a silent event without push or navigation", async () => {
    setOrder({ title: "Before the server update" });
    await renderInSafeArea(<OrderDetailScreen />);
    expect(await screen.findByText("Before the server update")).toBeTruthy();
    setOrder({ title: "Updated by Operations" });
    await act(async () => {
      invalidate("orders");
    });
    await waitFor(() =>
      expect(screen.getByText("Updated by Operations")).toBeTruthy(),
    );
  });

  it("shows the current order while its catalog labels are still loading", async () => {
    api.listCatalog.mockReturnValueOnce(new Promise(() => {}));
    setOrder({ title: "Current job" });
    await renderInSafeArea(<OrderDetailScreen />);
    expect(await screen.findByText("Current job")).toBeTruthy();
  });

  it("ignores an older focus response after a newer live read", async () => {
    let finishCatalog!: (catalog: unknown[]) => void;
    api.listCatalog.mockImplementationOnce(() => new Promise((resolve) => { finishCatalog = resolve; }));
    setOrder({ title: "Old focus response" });
    await renderInSafeArea(<OrderDetailScreen />);
    setOrder({ title: "New live response" });
    await act(async () => { invalidate("orders"); });
    expect(await screen.findByText("New live response")).toBeTruthy();
    await act(async () => { finishCatalog([]); });
    expect(screen.queryByText("Old focus response")).toBeNull();
    expect(screen.getByText("New live response")).toBeTruthy();
  });

  it("keeps a submitted payment after an older live read finishes", async () => {
    const payable: Order = {
      ...baseOrder,
      state: "awaiting_downpayment",
      paymentStatus: "unpaid",
      payments: {
        ...baseOrder.payments!,
        downpayment: {
          ...baseOrder.payments!.downpayment!,
          status: "not_submitted",
          reference: null,
          submittedAt: null,
          confirmedAt: null,
        },
      },
    };
    api.getOrder.mockResolvedValue(payable);
    api.submitPayment.mockResolvedValue({
      ...payable,
      state: "downpayment_review",
      paymentStatus: "downpayment_pending",
      payments: {
        ...payable.payments,
        downpayment: {
          ...payable.payments!.downpayment!,
          status: "pending_confirmation",
          reference: "1234567890123",
          submittedAt: "2026-09-15T10:00:00Z",
        },
      },
    });
    await renderInSafeArea(<OrderDetailScreen />);
    await screen.findByText("Review payment details");

    let finishCatalog!: (catalog: unknown[]) => void;
    api.listCatalog.mockImplementationOnce(() => new Promise((resolve) => {
      finishCatalog = resolve;
    }));
    await act(async () => { invalidate("orders"); });
    await waitFor(() => expect(finishCatalog).toBeDefined());
    // The receipt screenshot is already uploaded; the panel only needs the reference.
    await act(async () => {
      useOrderPayment.getState().setProof({
        phase: "stored", fileName: "receipt.jpg", fileId: "file_proof", localUri: null, progress: 1, error: null,
      });
    });
    await fireEvent.changeText(screen.getByLabelText("Payment reference"), "1234567890123");
    await fireEvent.press(screen.getByRole("tab", { name: "Help" }));
    expect(screen.queryByLabelText("Payment reference")).toBeNull();
    await fireEvent.press(screen.getByRole("tab", { name: "Status" }));
    expect(screen.getByLabelText("Payment reference").props.value).toBe("1234567890123");
    await fireEvent.press(screen.getByText("Review payment details"));
    await fireEvent.press(await screen.findByText("Send receipt for checking"));
    await screen.findByText("Downpayment submitted");

    await act(async () => { finishCatalog([]); });
    expect(screen.queryByText("Review payment details")).toBeNull();
    expect(screen.getByText("Downpayment submitted")).toBeTruthy();
  });

  it("opens a job that never stored a history instead of crashing", async () => {
    setOrder({ timeline: undefined as never });
    await renderInSafeArea(<OrderDetailScreen />);

    expect(await screen.findByText("Grand opening tarpaulin")).toBeTruthy();
    expect(
      screen.getByText(/Nothing has happened on this job yet/),
    ).toBeTruthy();
  });

  it("opens with what is happening, in plain language", async () => {
    await renderInSafeArea(<OrderDetailScreen />);

    expect(await screen.findByText("Grand opening tarpaulin")).toBeTruthy();
    // Header says what is happening, in the chip and on the record.
    expect(screen.getAllByText("In production").length).toBeGreaterThan(0);
    // The reference remains visible while the workflow state is human-readable.
    // The reference tag, not the raw key: `ord_demo_1` reads as DEMO_1.
    expect(screen.getByText("DEMO_1")).toBeTruthy();
    expect(screen.queryByText(baseOrder.state, { exact: true })).toBeNull();
  });

  it("keeps an older payload's typed notes off the history", async () => {
    // Before gridgo-api#112 a note was whatever was typed as the job moved,
    // shop payout stages and proof codes among them.
    setOrder({
      timeline: [
        ...baseOrder.timeline,
        {
          at: "2026-08-09T10:05:00+08:00",
          state: "production",
          by: "user_ops",
          note: "Payout milestone printing released",
          milestoneCode: "printing",
        },
      ],
    });
    await renderInSafeArea(<OrderDetailScreen />);

    expect(await screen.findByText("Grand opening tarpaulin")).toBeTruthy();
    expect(screen.getByText(/Supplier ·/)).toBeTruthy();
    expect(screen.queryByText("On the press this afternoon")).toBeNull();
    expect(screen.queryByText(/payout|milestone/i)).toBeNull();
  });

  it("writes the history in GRIDGO's plain words once the API sends them", async () => {
    setOrder({
      state: "supplier_self_qc",
      productionProgress: { status: "waiting_for_photo", photos: [] },
      timeline: [
        { at: "2026-08-08T10:00:00+08:00", state: "submitted", note: "Order submitted" },
        { at: "2026-08-09T10:00:00+08:00", state: "production", note: "In production" },
        { at: "2026-08-09T11:00:00+08:00", state: "supplier_self_qc", note: "Checking and packing your order" },
      ],
    });
    await renderInSafeArea(<OrderDetailScreen />);

    // The docket's latest step, and the same step heading the history.
    expect(await screen.findAllByText("Checking and packing your order")).toHaveLength(2);
    expect(screen.getByText("Order submitted")).toBeTruthy();
    // The plain projection names nobody, and nothing internal is on the record.
    expect(screen.queryByText(/Supplier ·|Operations ·/)).toBeNull();
  });

  it("turns a rejection into a correction on the same job", async () => {
    setOrder({
      state: "client_correction",
      timeline: [
        ...baseOrder.timeline,
        {
          at: "2026-08-09T11:00:00+08:00",
          state: "client_correction",
          by: "user_ops",
          note: "Bleed is missing on all four edges",
        },
      ],
    });
    await renderInSafeArea(<OrderDetailScreen />);

    expect(await screen.findByText("Replace the artwork")).toBeTruthy();
    // Shown as the reason to act on. History draws no typed notes from an
    // older payload, so it is said once.
    expect(
      screen.getAllByText("Bleed is missing on all four edges").length,
    ).toBe(1);
    expect(screen.getByText("Choose a corrected file")).toBeTruthy();
    expect(
      screen.getByText(/history, price and any payment stay/i),
    ).toBeTruthy();
  });

  it("never says Operations turned the file back when the client asked for the change", async () => {
    setOrder({
      state: "client_correction",
      correction: null,
      timeline: [
        { at: "2026-08-09T10:00:00+08:00", state: "proof_approval", note: "Proof ready for approval" },
        { at: "2026-08-09T11:00:00+08:00", state: "client_correction", note: "Artwork needs a change" },
      ],
    });
    await renderInSafeArea(<OrderDetailScreen />);
    expect(await screen.findByText("You asked for a change")).toBeTruthy();
    expect(screen.getByText("Choose your file")).toBeTruthy();
    expect(screen.getByText(/exactly as they are\. Send your file again/)).toBeTruthy();
    expect(screen.queryByText(/What Operations found|turned back|did not leave a note/)).toBeNull();
  });

  it("shows Operations' own reason for a correction from the plain projection", async () => {
    setOrder({
      state: "client_correction",
      productionProgress: { status: "waiting_for_photo", photos: [] },
      correction: {
        reason: "Bleed is missing on all four edges",
        requestedAt: "2026-08-09T11:00:00+08:00",
      },
      timeline: [
        { at: "2026-08-08T10:00:00+08:00", state: "submitted", note: "Order submitted" },
        { at: "2026-08-09T11:00:00+08:00", state: "client_correction", note: "Artwork needs a change" },
      ],
    });
    // History folded: the step's wording is then on screen once, as the
    // docket's latest step, and never again as the reason.
    useOrderSections.setState((state) => ({ open: { ...state.open, history: false } }));
    await renderInSafeArea(<OrderDetailScreen />);

    expect(await screen.findByText("Bleed is missing on all four edges")).toBeTruthy();
    expect(screen.getByText(/^What Operations found · /)).toBeTruthy();
    // The step's fixed wording stays on the record, never offered as the reason.
    expect(screen.getAllByText("Artwork needs a change")).toHaveLength(1);
  });

  it("says Operations left no note rather than passing off the step's wording", async () => {
    setOrder({
      state: "client_correction",
      productionProgress: { status: "waiting_for_photo", photos: [] },
      correction: null,
      timeline: [
        { at: "2026-08-09T11:00:00+08:00", state: "client_correction", note: "Artwork needs a change" },
      ],
    });
    // History folded: the step's wording is then on screen once, as the
    // docket's latest step, and never again as the reason.
    useOrderSections.setState((state) => ({ open: { ...state.open, history: false } }));
    await renderInSafeArea(<OrderDetailScreen />);

    expect(await screen.findByText(/Operations did not leave a note with this one/)).toBeTruthy();
    expect(screen.getAllByText("Artwork needs a change")).toHaveLength(1);
  });

  it("asks for a considered decision on the artwork proof, not a row tap", async () => {
    setOrder({ state: "proof_approval" });
    await renderInSafeArea(<OrderDetailScreen />);

    expect(await screen.findByText("Approve your artwork proof")).toBeTruthy();
    expect(screen.getByText("Approve & continue")).toBeTruthy();
    expect(screen.getByText("Request changes")).toBeTruthy();
  });

  it("does not show undefined items when a checkout order omitted quantity", async () => {
    setOrder({
      title: "Flyers",
      quantity: undefined as unknown as number,
      size: "",
      material: "",
      address: "",
      artworkName: null,
      artworkFileIds: [],
    });
    await renderInSafeArea(<OrderDetailScreen />);
    await fireEvent.press(await screen.findByRole("tab", { name: "Details" }));

    expect(await screen.findByText("Flyers")).toBeTruthy();
    expect(screen.queryByText(/undefined items/i)).toBeNull();
    expect(screen.getByText("Quantity")).toBeTruthy();
    expect(screen.getAllByText("—").length).toBeGreaterThan(0);
  });

  it("shows GRIDGO printing and delivery, and the fee without a peso amount", async () => {
    // The same sheet the receipt draws: Printing carries GRIDGO's charge, so
    // Printing + Delivery = Total and neither the shop's own ₱1,000.00 nor
    // the ₱100.00 cut is a line a client could read as a charge.
    setOrder({
      subtotalMinor: 100000,
      serviceFeeMinor: 10000,
      serviceFeeRateBps: 1000,
      deliveryFeeMinor: 2500,
      totalMinor: 112500,
    });
    await renderInSafeArea(<OrderDetailScreen />);
    await fireEvent.press(await screen.findByRole("tab", { name: "Details" }));

    await screen.findByText("Grand opening tarpaulin");
    expect(screen.getAllByText("Printing").length).toBeGreaterThan(0);
    expect(screen.getByText("₱1,100.00")).toBeTruthy();
    expect(screen.getByText("Service fee · 10%")).toBeTruthy();
    expect(screen.queryByText("₱1,000.00")).toBeNull();
    expect(screen.queryByText("₱100.00")).toBeNull();
    expect(screen.getByText("₱25.00")).toBeTruthy();
    expect(screen.getByText("₱1,125.00")).toBeTruthy();
    expect(screen.getByText("View receipt")).toBeTruthy();
    // Paused for the pilot (gridgoph/gridgo-web#61).
    expect(screen.queryByText("Request a physical invoice")).toBeNull();
    expect(screen.queryByText("View physical invoice request")).toBeNull();
    expect(screen.queryByText(/commission/i)).toBeNull();
  });

  it("offers a printed-invoice request when Super Admin has turned it on", async () => {
    api.getSettings.mockResolvedValue({
      issueWindowHours: 24,
      deliveryFeeBands: [{ maxDistanceMeters: null, feeMinor: 2500 }],
      serviceFeeRateBps: 1000,
      physicalInvoiceRequestsEnabled: true,
    });
    setOrder({
      subtotalMinor: 100000,
      serviceFeeMinor: 10000,
      serviceFeeRateBps: 1000,
      deliveryFeeMinor: 2500,
      totalMinor: 112500,
    });
    await renderInSafeArea(<OrderDetailScreen />);
    await fireEvent.press(await screen.findByRole("tab", { name: "Details" }));

    expect(await screen.findByText("Request a physical invoice")).toBeTruthy();
    expect(screen.queryByText("View physical invoice request")).toBeNull();
  });

  it("still shows a printed-invoice request filed before the pilot pause", async () => {
    setOrder({
      subtotalMinor: 100000,
      serviceFeeMinor: 10000,
      serviceFeeRateBps: 1000,
      deliveryFeeMinor: 2500,
      totalMinor: 112500,
      physicalInvoiceRequest: {
        orderId: "ord_demo_1",
        contactPerson: "Ana Reyes",
        officeAddress: "12 J.P. Laurel Ave",
        operatingHours: "Mon–Fri 9am–5pm",
        requestedAt: "2026-09-20T02:00:00.000Z",
        promisedDeliveryAt: null,
      },
    });
    await renderInSafeArea(<OrderDetailScreen />);
    await fireEvent.press(await screen.findByRole("tab", { name: "Details" }));

    await screen.findByText("Grand opening tarpaulin");
    expect(screen.getByText("View physical invoice request")).toBeTruthy();
    expect(screen.queryByText("Request a physical invoice")).toBeNull();
  });

  it("keeps the Flyers pack at the same ₱440 printing amount after checkout", async () => {
    setOrder({
      title: "Flyers", quantity: 1, subtotalMinor: 40000,
      serviceFeeMinor: 4000, serviceFeeRateBps: 1000,
      deliveryFeeMinor: 0, totalMinor: 44000,
      downpaymentMinor: 33000, balanceMinor: 11000, payments: {},
      fulfillmentMode: "pickup",
    });
    await renderInSafeArea(<OrderDetailScreen />);
    await fireEvent.press(await screen.findByRole("tab", { name: "Details" }));
    await screen.findByText("Flyers");
    expect(screen.getAllByText("₱440.00")).toHaveLength(2);
    expect(screen.getByText("Service fee · 10%")).toBeTruthy();
    expect(screen.queryByText("₱484.00")).toBeNull();
    expect(screen.queryByText("₱400.00")).toBeNull();
  });

  it("still folds the fee into printing when the order carries no rate", async () => {
    // A matched order as gridgo-api writes it: `subtotalMinor` is the shops'
    // own figure and `serviceFeeMinor` GRIDGO's charge. An older order has no
    // snapshotted rate, so the row is a plain "Service fee" — it still names
    // the fee and still shows no amount, and Printing + Delivery = Total.
    setOrder({ subtotalMinor: 84000, serviceFeeMinor: 8400, deliveryFeeMinor: 7500, totalMinor: 99900 });
    await renderInSafeArea(<OrderDetailScreen />);
    await fireEvent.press(await screen.findByRole("tab", { name: "Details" }));

    await screen.findByText("Grand opening tarpaulin");
    expect(screen.getByText("₱924.00")).toBeTruthy();
    expect(screen.getByText("Service fee")).toBeTruthy();
    expect(screen.queryByText("₱840.00")).toBeNull();
    expect(screen.queryByText("₱84.00")).toBeNull();
    expect(screen.getByText("₱75.00")).toBeTruthy();
    expect(screen.getByText("₱999.00")).toBeTruthy();
  });

  it("shows no sign of a service fee while Operations hides it, and the total still adds up", async () => {
    setServiceFeeSwitch(false);
    // Opening the order refreshes settings for the printed-invoice switch too.
    api.getSettings.mockResolvedValue(feeSettings(false));
    setOrder({
      subtotalMinor: 100000,
      serviceFeeMinor: 10000,
      serviceFeeRateBps: 1000,
      deliveryFeeMinor: 2500,
      totalMinor: 112500,
    });
    await renderInSafeArea(<OrderDetailScreen />);
    await fireEvent.press(await screen.findByRole("tab", { name: "Details" }));

    await screen.findByText("Grand opening tarpaulin");
    // Printing ₱1,100 (fee inside) + Delivery ₱25 = Total ₱1,125, as when shown.
    expect(screen.getByText("₱1,100.00")).toBeTruthy();
    expect(screen.getByText("₱25.00")).toBeTruthy();
    expect(screen.getByText("₱1,125.00")).toBeTruthy();
    expect(screen.queryByText("₱100.00")).toBeNull();
    expectNoServiceFee(screen);
  });

  it("names no fee before GRIDGO's settings are read", async () => {
    usePlatformSettings.setState({ settings: null });
    let resolveSettings!: (settings: PlatformSettings) => void;
    api.getSettings.mockReturnValue(new Promise<PlatformSettings>((resolve) => {
      resolveSettings = resolve;
    }));
    setOrder({ subtotalMinor: 84000, serviceFeeMinor: 8400, deliveryFeeMinor: 7500, totalMinor: 99900 });
    await renderInSafeArea(<OrderDetailScreen />);
    await fireEvent.press(await screen.findByRole("tab", { name: "Details" }));

    await screen.findByText("Grand opening tarpaulin");
    expect(screen.getByText("₱924.00")).toBeTruthy();
    expect(screen.getByText("₱999.00")).toBeTruthy();
    expect(usePlatformSettings.getState().settings).toBeNull();
    expectNoServiceFee(screen);
    // Settle the focus refresh so no in-flight read leaks into the next test.
    await act(async () => { resolveSettings(feeSettings(false)); });
    expectNoServiceFee(screen);
  });

  it("asks for the downpayment by QR, and never for cash or credits", async () => {
    setOrder({
      state: "awaiting_downpayment",
      paymentStatus: "unpaid",
      payments: {
        downpayment: {
          amountMinor: 84375,
          method: "qr_manual",
          status: "not_submitted",
          reference: null,
          submittedAt: null,
          confirmedAt: null,
        },
        balance: {
          amountMinor: 28125,
          method: "qr_manual",
          status: "not_submitted",
          reference: null,
          submittedAt: null,
          confirmedAt: null,
        },
      },
    });
    await renderInSafeArea(<OrderDetailScreen />);

    // The panel leads with the installment and the QR-plus-receipt flow.
    expect(await screen.findByText("Initial payment due")).toBeTruthy();
    // Once as the amount due, once on the money card's ledger below it.
    expect(screen.getAllByText("₱843.75").length).toBeGreaterThan(0);
    expect(screen.getByText("Show payment QR")).toBeTruthy();
    expect(screen.getByText("Review payment details")).toBeTruthy();
    // Cash is named once, to say it is gone — an ex-pilot client would
    // otherwise go looking for it. What must not exist is a way to choose it.
    expect(screen.queryByText(/pay with cash/i)).toBeNull();
    expect(screen.queryByText(/pilot credits/i)).toBeNull();
    expect(screen.queryByRole("button", { name: /cash|credits/i })).toBeNull();
  });

  it("sits in the waiting state honestly while Operations checks a payment", async () => {
    setOrder({
      state: "downpayment_review",
      paymentStatus: "downpayment_pending",
      payments: {
        downpayment: {
          amountMinor: 84375,
          method: "qr_manual",
          status: "pending_confirmation",
          reference: "GCASH-ABC123",
          submittedAt: "2026-08-09T09:00:00+08:00",
          confirmedAt: null,
        },
        balance: {
          amountMinor: 28125,
          method: "qr_manual",
          status: "not_submitted",
          reference: null,
          submittedAt: null,
          confirmedAt: null,
        },
      },
    });
    await renderInSafeArea(<OrderDetailScreen />);

    expect(await screen.findByText("Downpayment submitted")).toBeTruthy();
    expect(screen.getByText(/Operations checks your reference/)).toBeTruthy();
    expect(screen.getByText("GCASH-ABC123")).toBeTruthy();
    // Submitting a reference is not paying. Nothing here may say it is.
    expect(screen.queryByText(/paid in full/i)).toBeNull();
  });

  it("reads Waiting for review out of hours, and says when GRIDGO looks at the artwork", async () => {
    setOrder({
      state: "needs_qa",
      promiseBy: "2026-09-30T06:00:00.000Z",
      review: {
        status: "waiting_for_review",
        label: "Waiting for review",
        timeZone: "Asia/Manila",
        isOpenNow: false,
        reviewDelayed: false,
        artworkReviewMinutes: 60,
        scheduledReviewAt: "2026-09-26T00:00:00.000Z",
        reviewCompletesAt: "2026-09-26T01:00:00.000Z",
        originallyScheduledReviewAt: "2026-09-26T00:00:00.000Z",
        outsideHoursNotice: "outside_operating_hours",
        readyBy: "2026-09-30T06:00:00.000Z",
      },
    });
    await renderInSafeArea(<OrderDetailScreen />);

    expect(await screen.findByText("Waiting for review")).toBeTruthy();
    expect(screen.getByText("When GRIDGO reviews your artwork")).toBeTruthy();
    expect(screen.getByText(/nothing more is needed from you/)).toBeTruthy();
    // Placed, the date is the promise, not an estimate.
    expect(screen.queryByText("Ready by, estimated")).toBeNull();
    expect(screen.queryByText("Review delayed")).toBeNull();
  });

  it("never reads the shop's payout stages, and says nothing of photos to an older API", async () => {
    await renderInSafeArea(<OrderDetailScreen />);

    await screen.findByText("Grand opening tarpaulin");
    expect(screen.queryByText("PROGRESS")).toBeNull();
    expect(screen.queryByText(/Waiting for a progress photo/)).toBeNull();
    expect(screen.queryByText(/retention|milestone|payout/i)).toBeNull();
    expect(screen.queryByText(/50%|15%|10%/)).toBeNull();
  });

  it("says plainly that a progress photo has not come in yet", async () => {
    setOrder({ productionProgress: { status: "waiting_for_photo", photos: [] } });
    await renderInSafeArea(<OrderDetailScreen />);

    expect(await screen.findByText("Waiting for a progress photo")).toBeTruthy();
    expect(screen.getByText(/not packed without one/)).toBeTruthy();
  });

  it("still waits for a photo on a job Operations moved past the press", async () => {
    setOrder({
      state: "ready_for_dispatch",
      productionProgress: { status: "waiting_for_photo", photos: [] },
    });
    await renderInSafeArea(<OrderDetailScreen />);

    expect(await screen.findByText("Waiting for a progress photo")).toBeTruthy();
    expect(screen.getByText(/No photo came in while this job was being made/)).toBeTruthy();
  });

  it("shows the shop's progress photos under the step they were taken in, newest first", async () => {
    const expires = new Date(Date.now() + 5 * 60_000).toISOString();
    setOrder({
      productionProgress: {
        status: "photos_available",
        photos: [
          { fileId: "file_start", contentType: "image/jpeg", at: "2026-08-09T10:30:00+08:00", downloadUrl: "https://storage.test/start.jpg", downloadUrlExpiresAt: expires },
          { fileId: "file_done", contentType: "image/jpeg", at: "2026-08-09T14:00:00+08:00", downloadUrl: "https://storage.test/done.jpg", downloadUrlExpiresAt: expires },
        ],
      },
    });
    await renderInSafeArea(<OrderDetailScreen />);

    // The newest rides on the docket as a still; the history holds them all.
    expect(imageSource(await screen.findByTestId("sample-photo-thumbnail"))?.uri).toBe(
      "https://storage.test/done.jpg",
    );
    expect(screen.getByText(/2 updates · 2 photos/)).toBeTruthy();
    const images = screen.getAllByTestId("sample-photo-image");
    expect(images.map((image) => imageSource(image)?.uri)).toEqual([
      "https://storage.test/done.jpg",
      "https://storage.test/start.jpg",
    ]);
    expect(screen.getByText(/Tap one to see it full size/)).toBeTruthy();
    expect(screen.queryByText("Waiting for a progress photo")).toBeNull();
  });

  it("explains before pick-up that the live location has not started", async () => {
    setOrder({
      state: "rider_assigned",
      riderId: "user_rider",
      dropoff: { lat: 7.0853, lng: 125.6137, label: "Bajada, Davao City" },
    });
    api.getRiderTracking.mockResolvedValue({
      ping: null,
      tracking: { ...liveTracking, status: "inactive", ageSeconds: null, lastUpdatedAt: null },
    });
    await renderInSafeArea(<OrderDetailScreen />);

    expect(await screen.findByText("Live location starts at pick-up")).toBeTruthy();
    expect(screen.getAllByText("Rider assigned").length).toBeGreaterThan(0);
    expect(screen.getByText("Next: Heading to the shop")).toBeTruthy();
    // The order still rides under the map.
    await fireEvent.press(await screen.findByRole("tab", { name: "Details" }));
    expect(screen.getByText("Specifications")).toBeTruthy();
  });

  it("reports road distance from the rider, and never an ETA", async () => {
    setOrder({
      state: "out_for_delivery",
      riderId: "user_rider",
      dropoff: { lat: 7.0853, lng: 125.6137, label: "Bajada, Davao City" },
      // Client-facing: GRIDGO withholds the press's own pin and sends its own.
      pickup: { lat: 7.13267, lng: 125.611265, label: "GRIDGO Office" },
    });
    api.getRiderTracking.mockResolvedValue({
      ping: {
        id: "ping_1",
        orderId: "ord_demo_1",
        riderId: "user_rider",
        lat: 7.07,
        lng: 125.611,
        accuracy: null,
        at: new Date().toISOString(),
      },
      tracking: liveTracking,
    });

    await renderInSafeArea(<OrderDetailScreen />);

    expect(
      await screen.findByText(/4\.2 km from your drop-off by road/),
    ).toBeTruthy();
    expect(screen.getByText("Live location")).toBeTruthy();
    expect(screen.getByText("Last updated just now")).toBeTruthy();
    // OSRM returns a travel time; presenting it would read as a promise.
    expect(screen.queryByText(/10 min|arriv(es|ing|al)/i)).toBeNull();
    expect(screen.queryByText(/\bETA\b/)).toBeNull();
  });

  it("still draws the delivery when OSRM cannot be reached", async () => {
    setOrder({
      state: "out_for_delivery",
      riderId: "user_rider",
      dropoff: { lat: 7.0853, lng: 125.6137, label: "Bajada, Davao City" },
      // Client-facing: GRIDGO withholds the press's own pin and sends its own.
      pickup: { lat: 7.13267, lng: 125.611265, label: "GRIDGO Office" },
    });
    api.getRiderTracking.mockResolvedValue({
      ping: {
        id: "ping_1",
        orderId: "ord_demo_1",
        riderId: "user_rider",
        lat: 7.07,
        lng: 125.611,
        accuracy: null,
        at: new Date().toISOString(),
      },
      tracking: liveTracking,
    });
    osrm.fetchRoute.mockResolvedValue(
      jest
        .requireActual("@/lib/osrm")
        .fallbackRoute(
          { lat: 7.07, lng: 125.611 },
          { lat: 7.0853, lng: 125.6137 },
        ),
    );

    await renderInSafeArea(<OrderDetailScreen />);

    // Falls back to the straight line, and says which one the client reads.
    expect(await screen.findByText(/in a straight line/i)).toBeTruthy();
    expect(screen.getByLabelText(/Map showing your delivery address/)).toBeTruthy();
    expect(screen.queryByLabelText(/print shop/i)).toBeNull();
  });

  it("offers a real issue report while the window is open", async () => {
    setOrder({
      state: "issue_window_open",
      issueWindowOpenedAt: new Date(Date.now() - 60 * 60 * 1000).toISOString(),
      // Rounded down deliberately, so the card never promises more time than
      // the platform will actually allow: 23h and change reads as "about 23".
      issueWindowExpiresAt: new Date(
        Date.now() + 23 * 60 * 60 * 1000 + 60_000,
      ).toISOString(),
      timeline: [
        ...baseOrder.timeline,
        {
          at: new Date(Date.now() - 60 * 60 * 1000).toISOString(),
          state: "issue_window_open",
          by: "system",
          note: "",
        },
      ],
    });
    await renderInSafeArea(<OrderDetailScreen />);

    expect(await screen.findByText("Report a problem")).toBeTruthy();
    // The platform really expires the window under v2 and stamps the expiry on
    // the order, so the time left is honest to show — live, to the second
    // (report 5A28D524) — beside how long ago it arrived.
    expect(screen.getByText("Check window closes in")).toBeTruthy();
    expect(screen.getByText(/^23:0\d:\d\d$/)).toBeTruthy();
    expect(screen.getByText("Delivered 1 hour ago")).toBeTruthy();
    expect(screen.getByText(/^Closes /)).toBeTruthy();
  });

  it("recovers from a failed load with a retry rather than a blank screen", async () => {
    api.getOrder.mockRejectedValue(new Error("Network request failed"));
    await renderInSafeArea(<OrderDetailScreen />);

    expect(await screen.findByText(/Cannot reach GRIDGO/)).toBeTruthy();
    expect(screen.getByText("Try again")).toBeTruthy();
  });

  describe("when there is nothing behind this screen", () => {
    // A notification tap, a deep link, or a cold start on this route. The
    // native stack hides its own back control with no history, and an order is
    // not a tab — without a way out the client is left to OS gestures.
    it("puts a way back in the header", async () => {
      mockCanGoBack.mockReturnValue(false);
      await renderInSafeArea(<OrderDetailScreen />);

      await screen.findByText("Grand opening tarpaulin");
      expect(mockStackOptions).toHaveBeenCalled();
      const options = mockStackOptions.mock.calls.at(-1)?.[0] as {
        headerLeft?: unknown;
      };
      expect(typeof options.headerLeft).toBe("function");
    });

    it("leaves the header alone when the stack can go back on its own", async () => {
      await renderInSafeArea(<OrderDetailScreen />);

      await screen.findByText("Grand opening tarpaulin");
      expect(mockStackOptions).not.toHaveBeenCalled();
    });

    it("sends the failed-load escape to Orders rather than into an empty stack", async () => {
      mockCanGoBack.mockReturnValue(false);
      api.getOrder.mockRejectedValue(new Error("Network request failed"));
      await renderInSafeArea(<OrderDetailScreen />);

      await fireEvent.press(await screen.findByText("Back to orders"));

      expect(mockReplace).toHaveBeenCalledWith("/(tabs)/orders");
      expect(mockBack).not.toHaveBeenCalled();
    });
  });

  /**
   * Two endings, and the client only sees their own.
   *
   * A collected job is carried between two of GRIDGO's own places. Handing the
   * client a rider to watch dresses an errand of ours up as their delivery, and
   * sends them out of the door while the package is still on the road.
   */
  describe("a collected order", () => {
    const collecting = {
      fulfillmentMode: "pickup" as const,
      pickup: { lat: 7.13267, lng: 125.611265, label: "GRIDGO Office" },
    };

    const settled = {
      downpayment: { ...baseOrder.payments!.downpayment! },
      balance: { ...baseOrder.payments!.balance!, status: "confirmed" as const },
    };

    it("shows no rider while it is being carried to the office", async () => {
      setOrder({ ...collecting, state: "out_for_delivery", payments: settled });
      // Call history carries across tests in this file; only this render counts.
      api.getRiderTracking.mockClear();

      await renderInSafeArea(<OrderDetailScreen />);

      expect(
        await screen.findByText("On the way to GRIDGO Office"),
      ).toBeTruthy();
      expect(screen.queryByText(/out for delivery/i)).toBeNull();
      // Nothing asks the platform where the rider is, so nothing can draw them.
      expect(api.getRiderTracking).not.toHaveBeenCalled();
    });

    it("gives the counter and the address once it is on the shelf", async () => {
      setOrder({
        ...collecting,
        state: "awaiting_collection",
        payments: settled,
      });

      await renderInSafeArea(<OrderDetailScreen />);

      expect(await screen.findByText("READY AT THE COUNTER")).toBeTruthy();
      expect(screen.getByText("Open in Maps")).toBeTruthy();
      // The address they shopped with is not where this job is.
      await fireEvent.press(await screen.findByRole("tab", { name: "Details" }));
      expect(screen.getByText("Collect at")).toBeTruthy();
      expect(screen.queryByText("Deliver to")).toBeNull();
    });

    it("holds it, rather than calling it ready, while the balance is owed", async () => {
      setOrder({ ...collecting, state: "awaiting_collection" });

      await renderInSafeArea(<OrderDetailScreen />);

      expect(await screen.findByText("HELD AT THE COUNTER")).toBeTruthy();
      expect(screen.queryByText("READY AT THE COUNTER")).toBeNull();
      // The screen's one yellow control is the payment, not the walk.
      expect(screen.getAllByText(/remaining balance/i).length).toBeGreaterThan(
        0,
      );
    });
  });

  describe("a finished job", () => {
    const finished: Partial<Order> = {
      state: "completed",
      riderId: "user_rider",
      paymentStatus: "paid",
      payments: {
        ...baseOrder.payments!,
        balance: {
          ...baseOrder.payments!.balance!,
          status: "confirmed",
          reference: "GCASH-XYZ789",
          submittedAt: "2026-08-11T09:00:00+08:00",
          confirmedAt: "2026-08-11T09:30:00+08:00",
        },
      },
      timeline: [
        ...baseOrder.timeline,
        { at: "2026-08-11T16:12:00+08:00", state: "delivered", by: "user_rider", note: "" },
        { at: "2026-08-11T16:12:00+08:00", state: "issue_window_open", by: "system", note: "" },
        {
          at: "2026-08-12T16:12:00+08:00",
          state: "completed",
          by: "system",
          note: "Issue window expired with no active claim",
        },
      ],
    };

    it("says the job is complete and that nothing was wrong, instead of a shrug", async () => {
      setOrder(finished);

      await renderInSafeArea(<OrderDetailScreen />);

      expect(await screen.findByText("Job complete")).toBeTruthy();
      await waitFor(() =>
        expect(screen.getByText(/check window closed with nothing reported/)).toBeTruthy(),
      );
      expect(screen.getByText(/Your payment is settled in full/)).toBeTruthy();
      // The fact rows repeat the sentence; the received view leaves them to
      // View details' history and payment (report 5A28D524).
      expect(screen.queryByText("Closed, nothing reported")).toBeNull();
      // The old one-liner and the "we will tell your phone" offer both belong
      // to a job that is still going.
      expect(screen.queryByText("This job is closed.")).toBeNull();
      expect(screen.queryByText("Get these on your phone")).toBeNull();
      expect(screen.queryByText("Get GRIDGO news on this phone")).toBeNull();
      // The rating prompt stays the finished job's one action.
      expect(screen.getByText("Print rating")).toBeTruthy();
    });

    it("tells a client who reported a problem that it was settled, not that nothing happened", async () => {
      setOrder(finished);
      api.listIssues.mockResolvedValue([
        {
          id: "iss_1",
          orderId: "ord_demo_1",
          clientId: "user_client",
          description: "Colour is washed out across all 200 flyers",
          kind: "material_quality",
          status: "resolved",
          createdAt: "2026-08-11T18:00:00+08:00",
          updatedAt: "2026-08-12T09:00:00+08:00",
          resolvedAt: "2026-08-12T09:00:00+08:00",
          resolution: "Reprinted",
        },
      ]);

      await renderInSafeArea(<OrderDetailScreen />);

      expect(await screen.findByText("Job complete")).toBeTruthy();
      expect(await screen.findByText(/problem you reported was settled/)).toBeTruthy();
      expect(screen.queryByText(/nothing reported/)).toBeNull();
    });

    it("speaks of collecting for a job fetched from the counter", async () => {
      setOrder({ ...finished, fulfillmentMode: "pickup" });

      await renderInSafeArea(<OrderDetailScreen />);

      expect(await screen.findByText("Job complete")).toBeTruthy();
      expect(await screen.findByText(/collected at GRIDGO Office/)).toBeTruthy();
      // Nothing says delivered to a person who fetched the job themselves.
      expect(screen.queryByText(/was delivered/)).toBeNull();
    });
  });
});
