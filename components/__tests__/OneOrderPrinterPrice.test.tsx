import { fireEvent, screen, within } from "@testing-library/react-native";
import { PrinterStep, type MapProps } from "@/components/oneOrder/Printer";
import { useOneQuote } from "@/hooks/useOneQuote";
import type { Printer } from "@/lib/onePrinter";
import type { PrintService } from "@/lib/serviceOrder";
import { renderScreen } from "@/test/renderScreen";
import { expectNoServiceFee, setServiceFeeSwitch } from "@/test/serviceFeeSwitch";
import { job, shop } from "@/test/serviceOrder";

jest.mock("@/hooks/useOneQuote", () => ({ useOneQuote: jest.fn() }));
jest.mock("@/components/express/PrinterMap", () => ({ PrinterMap: () => null }));
jest.mock("@/components/express/PrinterStep", () => ({
  Chip: ({ label, onPress }: { label: string; onPress: () => void }) => {
    const { Text } = jest.requireActual("react-native");
    return <Text onPress={onPress}>{label}</Text>;
  },
}));
jest.mock("@/components/Sheet", () => ({ Sheet: ({ children, open }: { children: unknown; open: boolean }) => open ? children : null }));

// Issue report 7AF18935: Documents, four pages, two copies, Print now, an open shop at ₱29.
const documents = { ...job.service, serviceId: "ap_document_printing", name: "Documents", perPage: true, quantityStep: 1, quantityUnit: "copies" } as PrintService;
const order = { ...job, service: documents, quantity: 2 };
// The map's price object carries the total alone, which the shared card type does not allow for.
const printer = { ...shop, isOpenNow: true, pickup: "shop", selectionToken: "offer", price: { totalMinor: 2900 } } as unknown as Printer;

async function show(card: Printer, props: Partial<MapProps> = {}) {
  jest.mocked(useOneQuote).mockReturnValue({
    fresh: true, retry: jest.fn(), loading: false, admin: undefined, error: "",
    data: { shops: [card], pick: { supplierId: card.supplierId, reason: "Nearest" } },
  } as never);
  await renderScreen(<PrinterStep job={order} timing={{ mode: "now" }} update={jest.fn()} prefer={jest.fn()} send={jest.fn()}
    admin={jest.fn()} fallback={jest.fn()} destination="pickup" clearError={jest.fn()}
    filters={{ place: { lat: 7, lng: 125, label: "Home", addressId: null }, verifiedOnly: false }} {...props} />);
  return screen.queryByTestId("one-printer-breakdown");
}

beforeEach(() => setServiceFeeSwitch(true));
afterEach(() => jest.restoreAllMocks());

it("says what the price covers and that the shop has no line, on Print now", async () => {
  const breakdown = await show({ ...printer, jobsAhead: 0 });
  expect(screen.getByText("300 m · No line")).toBeTruthy();
  expect(within(breakdown!).getByText("Printing · 8 pages")).toBeTruthy();
  expect(within(breakdown!).getByText("₱29")).toBeTruthy();
  // The fee is inside Printing: its row explains and never names an amount.
  expect(within(breakdown!).getByLabelText("Service fee. View more")).toBeTruthy();
  expect(screen.queryByTestId("service-fee-amount")).toBeNull();
  // Delivery or pickup is quoted at Pay, so no Total is claimed here.
  expect(within(breakdown!).getByLabelText("Pickup, Set at Pay")).toBeTruthy();
  expect(screen.queryByText(/total/i)).toBeNull();
});

it("counts the jobs ahead when the shop has a line", async () => {
  await show({ ...printer, jobsAhead: 1 });
  expect(screen.getByText("300 m · 1 in line")).toBeTruthy();
});

it("claims no line for a dated order, and says delivery is added at Pay", async () => {
  const breakdown = await show({ ...printer, jobsAhead: 0 }, { timing: { mode: "dated", date: "2099-01-01" }, destination: "delivery" });
  expect(screen.queryByText(/No line|in line/)).toBeNull();
  expect(screen.getByText("300 m")).toBeTruthy();
  expect(within(breakdown!).getByLabelText("Delivery, Added at Pay")).toBeTruthy();
});

it("shows no sign of the fee when Operations hides it, and the same price", async () => {
  setServiceFeeSwitch(false);
  const breakdown = await show({ ...printer, jobsAhead: 0 });
  expectNoServiceFee(screen);
  expect(within(breakdown!).getByText("₱29")).toBeTruthy();
});

it("draws no breakdown for a shop that cannot take the order", async () => {
  const breakdown = await show({ ...printer, selectable: false, unavailabilityReason: "shop_closed", jobsAhead: 0 });
  expect(breakdown).toBeNull();
  expect(screen.queryByText(/No line/)).toBeNull();
  expect(screen.getByText("Closed")).toBeTruthy();
});

// Last in the file: it presses.
it("explains the service fee on a tap", async () => {
  await show({ ...printer, jobsAhead: 0 });
  await fireEvent.press(screen.getByLabelText("Service fee. View more"));
  expect(await screen.findByText("The fee directly goes into improving app operations and customer care.")).toBeTruthy();
  expect(screen.queryByTestId("service-fee-amount")).toBeNull();
});
