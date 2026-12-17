import { screen } from "@testing-library/react-native";
import { Dimensions, StyleSheet } from "react-native";

import { Controls } from "@/components/oneOrder/Controls";
import { Order } from "@/components/oneOrder/Order";
import { PrinterStep } from "@/components/oneOrder/Printer";
import { ServiceResults } from "@/components/oneOrder/Services";
import { useOneQuote } from "@/hooks/useOneQuote";
import * as one from "@/lib/oneOrder";
import * as drafts from "@/lib/orderDraft";
import { flowSettings } from "@/test/flowSwitches";
import { renderScreen } from "@/test/renderScreen";
import { job, service, shop } from "@/test/serviceOrder";

const mockTitles: string[] = [];
let mockHeader: { headerRight?: () => unknown; headerTitle?: unknown } = {};
jest.mock("expo-router", () => ({
  Stack: { Screen: ({ options }: { options: { title: string } }) => { mockTitles.push(options.title); mockHeader = options as never; return null; } },
  useFocusEffect: () => undefined,
  useRouter: () => ({ push: jest.fn(), back: jest.fn(), replace: jest.fn() }),
}));
jest.mock("expo-router/react-navigation", () => ({ usePreventRemove: () => undefined }));
jest.mock("@/hooks/useOneQuote", () => ({ useOneQuote: jest.fn() }));
jest.mock("@/hooks/useAppActive", () => ({ useAppActive: () => false }));
jest.mock("@/hooks/useLiveRefresh", () => ({ useLiveRefresh: () => {} }));
jest.mock("@/components/express/PrinterMap", () => ({ PrinterMap: () => null }));
jest.mock("@/components/express/PrinterStep", () => ({ Chip: () => null }));
jest.mock("@/components/orderFlow/ServiceHeaderActions", () => ({ ServiceHeaderActions: () => null, serviceHeaderRight: () => null }));

const normal = Dimensions.get("window");
const phone = (width: number, fontScale: number) => Dimensions.set({ window: { width, height: 800, scale: 2, fontScale } });
afterAll(() => Dimensions.set({ window: normal }));

beforeEach(() => {
  mockTitles.length = 0;
  jest.mocked(useOneQuote).mockReturnValue({
    fresh: true, retry: jest.fn(), loading: false, admin: undefined, error: "",
    data: { shops: [{ ...shop, selectionToken: "t" }], pick: { supplierId: shop.supplierId, reason: "Nearest" } },
  } as never);
});
afterEach(() => jest.restoreAllMocks());

// At text 1.3 "125" was cut off in a box sized for normal text.
it.each([1, 1.3])("gives a three-digit quantity room at text size %s", async (scale) => {
  phone(360, scale);
  await renderScreen(<Controls job={{ ...job, quantity: 125 }} change={jest.fn()} />);
  const { width } = StyleSheet.flatten(screen.getByLabelText("Quantity").props.style);
  // A bold digit is about 10 wide at normal size.
  expect(width).toBeGreaterThanOrEqual(3 * 10 * scale);
});

// "Lovis Printshop" was squeezed beside the price until "Printshop" broke in two.
it.each([1, 1.3])("keeps a shop name wide enough for a whole word at text size %s", async (scale) => {
  phone(360, scale);
  await renderScreen(<PrinterStep job={job} timing={{ mode: "now" }} update={jest.fn()} prefer={jest.fn()} send={jest.fn()}
    admin={jest.fn()} fallback={jest.fn()} destination="pickup" clearError={jest.fn()}
    filters={{ place: { lat: 7, lng: 125, label: "Home", addressId: null }, verifiedOnly: false }} />);
  const widths = screen.getAllByText(shop.name).map((node) => StyleSheet.flatten(node.parent!.props.style)?.minWidth);
  // "Enterprises" in the heading size is about 115 wide.
  expect(widths).toContain(120 * scale);
});

async function printerStep() {
  jest.spyOn(drafts, "restoreDraft").mockResolvedValue({ job, step: "map", timing: { mode: "dated", date: "2099-01-05" }, notice: "" });
  const saved = drafts.draftOf(job, "map", { category: "marketing_collateral" });
  await renderScreen(<Order settings={flowSettings({ one: true })} start={{ category: "marketing_collateral" }} saved={saved} />);
  await screen.findByText(new RegExp("Send order to " + shop.name));
  expect(mockTitles).toContain("Who prints it?");
  // The date is drawn on the page when it isn't in the header.
  return screen.queryByText(/5 Jan/i) !== null;
}
it.each([[390, 1, false], [360, 1, true], [390, 1.3, true], [360, 1.3, true], [320, 1.3, true]])(
  "leaves the title whole at %s wide and text %s", async (width, scale, below) => {
    phone(width, scale);
    expect(await printerStep()).toBe(below);
    expect(mockHeader.headerRight).toBeTruthy();
  });

it("titles the big order form Big order, also when a person comes back to it", async () => {
  phone(390, 1);
  jest.spyOn(drafts, "restoreDraft").mockResolvedValue({ job, step: "big" as never, notice: "" });
  await renderScreen(<Order settings={flowSettings({ one: true, big: true })} start={{ category: "marketing_collateral" }}
    saved={drafts.draftOf(job, "preview", { category: "marketing_collateral" })} />);
  await screen.findByText("Send to GRIDGO");
  expect(mockTitles.at(-1)).toBe("Big order");
});

it("draws one row for a product GRIDGO lists twice, and keeps Coming soon for the rest", async () => {
  const soon = { ...service, serviceId: "ap_banners", name: "Tarpaulins & banners", status: "soon" as const, controls: [], rates: [] };
  const live = { ...service, serviceId: "ap_banners_live", name: "Tarpaulins & Banners " };
  jest.spyOn(one, "oneServices").mockResolvedValue({ services: [soon, live, { ...soon, serviceId: "ap_mugs", name: "Mugs" }], requests: [] } as never);
  await renderScreen(<ServiceResults query="" category="marketing_collateral" pick={jest.fn()} />);
  expect(await screen.findAllByText(/Tarpaulins & banners/i)).toHaveLength(1);
  expect(screen.getByText("Mugs")).toBeTruthy();
  expect(screen.getAllByText("Coming soon")).toHaveLength(1);
});

// The product list kept the last product's pill, and its long title ran under the bell.
it.each([[390, 1, false], [360, 1, true], [360, 1.3, true], [320, 1.3, true]])(
  "gives the product list its own header at %s wide and text %s", async (width, scale, twoLines) => {
    phone(width, scale);
    jest.spyOn(one, "oneServices").mockResolvedValue({ services: [], requests: [] } as never);
    await renderScreen(<Order settings={flowSettings({ one: true })} start={{ category: "marketing_collateral" }} />);
    expect(mockTitles.at(-1)).toBe("What do you want to print?");
    expect(mockHeader.headerRight).toBeTruthy();
    expect(!!mockHeader.headerTitle).toBe(twoLines);
  });
